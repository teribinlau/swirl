/*
MIT License

Copyright (c) 2017 Pavel Dobryakov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

'use strict';

// Simulation section

const canvas = document.getElementsByTagName('canvas')[0];
resizeCanvas();

let config = {
    SIM_RESOLUTION: 128,
    DYE_RESOLUTION: 1024,
    CAPTURE_RESOLUTION: 512,
    DENSITY_DISSIPATION: 3.4,
    VELOCITY_DISSIPATION: 1.16,
    PRESSURE: 0.31,
    PRESSURE_ITERATIONS: 20,
    CURL: 26,
    SPLAT_RADIUS: 0.32,
    SPLAT_FORCE: 6000,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 10,
    PAUSED: false,
    BACK_COLOR: { r: 0, g: 0, b: 0 },
    TRANSPARENT: false,
    BLOOM: false,
    BLOOM_ITERATIONS: 8,
    BLOOM_RESOLUTION: 256,
    BLOOM_INTENSITY: 0.31,
    BLOOM_THRESHOLD: 0.38,
    BLOOM_SOFT_KNEE: 0.7,
    SUNRAYS: false,
    SUNRAYS_RESOLUTION: 196,
    SUNRAYS_WEIGHT: 0.4,
    BRIGHTNESS: 1,            // how bright the dye is shown (see gradeSource); each mode has its own, see PRESETS
    HIGHLIGHTS: 0.6,          // how far the brightest dye pales towards white
    MATERIAL: 'DEFAULT',      // how the dye is shaded: 'DEFAULT' | 'CHROME' | 'OIL' (see SURFACES) | 'PAPER' (see finishShaderSource)
    MATERIAL_RELIEF: 5,       // CHROME / OIL: how strongly density tilts the surface
    MATERIAL_TINT: 0.4,       // CHROME / OIL: how much of the dye colour the surface keeps
    COMPOSITION: 'PLAIN',     // how the picture is laid out: 'PLAIN' | 'MIRROR' | 'PUSH' (see COMPOSITION)
    COMPOSITION_SPEED: 1,     // how fast the mirrors turn / how fast the picture comes nearer
    MIRRORS: 6,               // MIRROR: how many times the picture repeats round the middle (each time with its mirror image)
    WASH: true,               // whether a new scene flows in over the old one, and lands on the beat (see WASH)
    BUILD_UP: 0.8,            // how much the picture draws itself together before a drop, 0..1 (see BUILD-UP)
}

function pointerPrototype () {
    this.id = -1;
    this.texcoordX = 0;
    this.texcoordY = 0;
    this.prevTexcoordX = 0;
    this.prevTexcoordY = 0;
    this.deltaX = 0;
    this.deltaY = 0;
    this.down = false;
    this.moved = false;
    this.color = [30, 0, 300];
}

let pointers = [];
let splatStack = [];
pointers.push(new pointerPrototype());

const { gl, ext } = getWebGLContext(canvas);

if (isMobile()) {
    config.DYE_RESOLUTION = 512;
}
if (!ext.supportLinearFiltering) {
    config.DYE_RESOLUTION = 512;
    config.SHADING = false;
    config.BLOOM = false;
    config.SUNRAYS = false;
}

function getWebGLContext (canvas) {
    const params = { alpha: true, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false };

    let gl = canvas.getContext('webgl2', params);
    const isWebGL2 = !!gl;
    if (!isWebGL2)
        gl = canvas.getContext('webgl', params) || canvas.getContext('experimental-webgl', params);

    let halfFloat;
    let supportLinearFiltering;
    if (isWebGL2) {
        gl.getExtension('EXT_color_buffer_float');
        supportLinearFiltering = gl.getExtension('OES_texture_float_linear');
    } else {
        halfFloat = gl.getExtension('OES_texture_half_float');
        supportLinearFiltering = gl.getExtension('OES_texture_half_float_linear');
    }

    gl.clearColor(0.0, 0.0, 0.0, 1.0);

    const halfFloatTexType = isWebGL2 ? gl.HALF_FLOAT : halfFloat.HALF_FLOAT_OES;
    let formatRGBA;
    let formatRG;
    let formatR;

    if (isWebGL2)
    {
        formatRGBA = getSupportedFormat(gl, gl.RGBA16F, gl.RGBA, halfFloatTexType);
        formatRG = getSupportedFormat(gl, gl.RG16F, gl.RG, halfFloatTexType);
        formatR = getSupportedFormat(gl, gl.R16F, gl.RED, halfFloatTexType);
    }
    else
    {
        formatRGBA = getSupportedFormat(gl, gl.RGBA, gl.RGBA, halfFloatTexType);
        formatRG = getSupportedFormat(gl, gl.RGBA, gl.RGBA, halfFloatTexType);
        formatR = getSupportedFormat(gl, gl.RGBA, gl.RGBA, halfFloatTexType);
    }

    return {
        gl,
        ext: {
            formatRGBA,
            formatRG,
            formatR,
            halfFloatTexType,
            supportLinearFiltering
        }
    };
}

function getSupportedFormat (gl, internalFormat, format, type)
{
    if (!supportRenderTextureFormat(gl, internalFormat, format, type))
    {
        switch (internalFormat)
        {
            case gl.R16F:
                return getSupportedFormat(gl, gl.RG16F, gl.RG, type);
            case gl.RG16F:
                return getSupportedFormat(gl, gl.RGBA16F, gl.RGBA, type);
            default:
                return null;
        }
    }

    return {
        internalFormat,
        format
    }
}

function supportRenderTextureFormat (gl, internalFormat, format, type) {
    let texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

    let fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    let status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    return status == gl.FRAMEBUFFER_COMPLETE;
}

function isMobile () {
    return /Mobi|Android/i.test(navigator.userAgent) || isIOS();
}

// iOS / iPadOS Safari requires a user gesture to show the getUserMedia prompt
// and to resume an AudioContext, so any auto-start of the mic at page load
// fails silently. iPad on iPadOS 13+ reports a Mac userAgent — detect it via
// the touch-point trick.
function isIOS () {
    const ua = navigator.userAgent;
    if (/iPhone|iPod|iPad/i.test(ua)) return true;
    return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

// Desktop Safari ALSO blocks getUserMedia outside a user gesture, and it has
// no Permissions API 'microphone' query to tell "needs a tap" apart from
// "denied" — so treat every Safari like iOS: never auto-start the mic,
// always start from the user's tap. (Chrome on iOS reports CriOS, Edge EdgiOS
// — they inherit WebKit's rules anyway via isIOS.)
function isSafari () {
    const ua = navigator.userAgent;
    return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR/i.test(ua);
}

// The desktop app (app/ in the repository, built with Electron) runs this page and says what it can do through
// window.swirlApp = { platform, systemAudio, version } (see app/preload.js). In a browser, and in the mobile apps,
// it is not there.
const APP = window.swirlApp || null;

// Whether "Browser tab / system audio" can work here. In the desktop app it is "System audio": everything the
// computer plays, which only Windows lets an app take.
function canCaptureDisplay () {
    if (APP) return !!APP.systemAudio;
    return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !isSafari() && !isPhoneOrTablet();
}

// A phone or a tablet (any browser on them, and the mobile apps): no tab or system audio there. iPhones and iPads
// run WebKit, which gives a screen share no sound even where it has getDisplayMedia; Android has no getDisplayMedia.
function isPhoneOrTablet () {
    return isIOS() || /Android/i.test(navigator.userAgent);
}

// macOS (not iOS). Display-capture audio rules differ per OS: on a Mac no
// browser can capture whole-screen/window audio — only Chrome/Edge TAB
// shares carry audio — while on Windows "entire screen + share audio" works.
function isMacPlatform () {
    return /Mac/i.test(navigator.platform) && !isIOS();
}

function captureScreenshot () {
    let res = getResolution(config.CAPTURE_RESOLUTION);
    let target = createFBO(res.width, res.height, ext.formatRGBA.internalFormat, ext.formatRGBA.format, ext.halfFloatTexType, gl.NEAREST);
    render(target);

    let texture = framebufferToTexture(target);
    texture = normalizeTexture(texture, target.width, target.height);

    let captureCanvas = textureToCanvas(texture, target.width, target.height);
    let datauri = captureCanvas.toDataURL();
    downloadURI('fluid.png', datauri);
    URL.revokeObjectURL(datauri);
}

function framebufferToTexture (target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    let length = target.width * target.height * 4;
    let texture = new Float32Array(length);
    gl.readPixels(0, 0, target.width, target.height, gl.RGBA, gl.FLOAT, texture);
    return texture;
}

function normalizeTexture (texture, width, height) {
    let result = new Uint8Array(texture.length);
    let id = 0;
    for (let i = height - 1; i >= 0; i--) {
        for (let j = 0; j < width; j++) {
            let nid = i * width * 4 + j * 4;
            result[nid + 0] = clamp01(texture[id + 0]) * 255;
            result[nid + 1] = clamp01(texture[id + 1]) * 255;
            result[nid + 2] = clamp01(texture[id + 2]) * 255;
            result[nid + 3] = clamp01(texture[id + 3]) * 255;
            id += 4;
        }
    }
    return result;
}

function clamp01 (input) {
    return Math.min(Math.max(input, 0), 1);
}

function textureToCanvas (texture, width, height) {
    let captureCanvas = document.createElement('canvas');
    let ctx = captureCanvas.getContext('2d');
    captureCanvas.width = width;
    captureCanvas.height = height;

    let imageData = ctx.createImageData(width, height);
    imageData.data.set(texture);
    ctx.putImageData(imageData, 0, 0);

    return captureCanvas;
}

function downloadURI (filename, uri) {
    let link = document.createElement('a');
    link.download = filename;
    link.href = uri;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

class Material {
    constructor (vertexShader, fragmentShaderSource) {
        this.vertexShader = vertexShader;
        this.fragmentShaderSource = fragmentShaderSource;
        this.programs = [];
        this.activeProgram = null;
        this.uniforms = [];
    }

    setKeywords (keywords) {
        let hash = 0;
        for (let i = 0; i < keywords.length; i++)
            hash += hashCode(keywords[i]);

        let program = this.programs[hash];
        if (program == null)
        {
            let fragmentShader = compileShader(gl.FRAGMENT_SHADER, this.fragmentShaderSource, keywords);
            program = createProgram(this.vertexShader, fragmentShader);
            this.programs[hash] = program;
        }

        if (program == this.activeProgram) return;

        this.uniforms = getUniforms(program);
        this.activeProgram = program;
    }

    bind () {
        gl.useProgram(this.activeProgram);
    }
}

class Program {
    constructor (vertexShader, fragmentShader) {
        this.uniforms = {};
        this.program = createProgram(vertexShader, fragmentShader);
        this.uniforms = getUniforms(this.program);
    }

    bind () {
        gl.useProgram(this.program);
    }
}

function createProgram (vertexShader, fragmentShader) {
    let program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        console.trace(gl.getProgramInfoLog(program));

    return program;
}

function getUniforms (program) {
    let uniforms = [];
    let uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < uniformCount; i++) {
        let uniformName = gl.getActiveUniform(program, i).name;
        uniforms[uniformName] = gl.getUniformLocation(program, uniformName);
    }
    return uniforms;
}

function compileShader (type, source, keywords) {
    source = addKeywords(source, keywords);

    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        console.trace(gl.getShaderInfoLog(shader));

    return shader;
};

function addKeywords (source, keywords) {
    if (keywords == null) return source;
    let keywordsString = '';
    keywords.forEach(keyword => {
        keywordsString += '#define ' + keyword + '\n';
    });
    return keywordsString + source;
}

const baseVertexShader = compileShader(gl.VERTEX_SHADER, `
    precision highp float;

    attribute vec2 aPosition;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform vec2 texelSize;

    void main () {
        vUv = aPosition * 0.5 + 0.5;
        vL = vUv - vec2(texelSize.x, 0.0);
        vR = vUv + vec2(texelSize.x, 0.0);
        vT = vUv + vec2(0.0, texelSize.y);
        vB = vUv - vec2(0.0, texelSize.y);
        gl_Position = vec4(aPosition, 0.0, 1.0);
    }
`);

const blurVertexShader = compileShader(gl.VERTEX_SHADER, `
    precision highp float;

    attribute vec2 aPosition;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    uniform vec2 texelSize;

    void main () {
        vUv = aPosition * 0.5 + 0.5;
        float offset = 1.33333333;
        vL = vUv - texelSize * offset;
        vR = vUv + texelSize * offset;
        gl_Position = vec4(aPosition, 0.0, 1.0);
    }
`);

const blurShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    uniform sampler2D uTexture;

    void main () {
        vec4 sum = texture2D(uTexture, vUv) * 0.29411764;
        sum += texture2D(uTexture, vL) * 0.35294117;
        sum += texture2D(uTexture, vR) * 0.35294117;
        gl_FragColor = sum;
    }
`);

const copyShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    uniform sampler2D uTexture;

    void main () {
        gl_FragColor = texture2D(uTexture, vUv);
    }
`);

const clearShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    uniform sampler2D uTexture;
    uniform float value;

    void main () {
        gl_FragColor = value * texture2D(uTexture, vUv);
    }
`);

const colorShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;

    uniform vec4 color;

    void main () {
        gl_FragColor = color;
    }
`);

const checkerboardShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTexture;
    uniform float aspectRatio;

    #define SCALE 25.0

    void main () {
        vec2 uv = floor(vUv * SCALE * vec2(aspectRatio, 1.0));
        float v = mod(uv.x + uv.y, 2.0);
        v = v * 0.1 + 0.8;
        gl_FragColor = vec4(vec3(v), 1.0);
    }
`);

// The surface of the pond, as the display shaders see it (see WATER for the pond itself).
// waterSlope: which way and how steeply the water tilts at a point, from the heights of the four
// cells round it. waterLight: what the surface adds to the picture there. The pond lies under a dusk
// sky that is dark overhead and has a band of light low over the far bank, in the direction LIGHT on
// the screen; water mirrors the part of the sky it leans towards, so the side of a ripple that leans
// towards the light is bright, the more the steeper, up to the slope that mirrors the horizon itself
// (beyond it the bank shows: dark again, which draws a thin bright line on a steep ripple) — and the
// side that leans away is darker than flat water. A lamp in that sky puts a glint on the slopes that
// face it squarely. Far water lies flatter to the eye and mirrors more: it is a little lighter
// towards the top of the screen. `under`: the picture below the surface, which tints the light near
// it (a drop's own colour).
const waterSurfaceSource = `
    uniform sampler2D uWater;       // r: how high the water stands
    uniform vec2 waterTexel;        // one cell of the pond, in screen fractions
    uniform vec4 waterLook;         // x: how much of the surface shows, 0..1; y: relief; z: how far it shifts what is under it, in cells
    uniform vec3 waterTint;         // the colour of the sky's light

    const vec2 LIGHT = vec2(-0.3162, 0.9487);

    vec2 waterSlope (vec2 uv) {
        float l = texture2D(uWater, uv - vec2(waterTexel.x, 0.0)).r;
        float r = texture2D(uWater, uv + vec2(waterTexel.x, 0.0)).r;
        float b = texture2D(uWater, uv - vec2(0.0, waterTexel.y)).r;
        float t = texture2D(uWater, uv + vec2(0.0, waterTexel.y)).r;
        return vec2(r - l, t - b) * waterLook.y;
    }

    vec3 waterLight (vec2 slope, vec2 uv, vec3 under) {
        vec2 lean = -slope / sqrt(1.0 + dot(slope, slope));         // the level part of the surface's normal
        float f = dot(lean, LIGHT) + (uv.y - 0.5) * 0.1;              // how far it leans towards the light
        float g = dot(lean, vec2(LIGHT.y, -LIGHT.x));               // and across it
        float sky = f < 0.31 ? exp((f - 0.31) / 0.12) : exp((0.31 - f) / 0.14);
        float lamp = exp(-((f - 0.21) * (f - 0.21) + g * g * 0.5) / 0.006);
        float tone = max(under.r, max(under.g, under.b));
        vec3 colour = mix(waterTint, under / max(tone, 0.001), clamp(tone * 2.0, 0.0, 0.7));
        // the brighter the light a slope mirrors, the paler it is: the band over the bank is all but white
        vec3 light = mix(colour, vec3(1.0), 0.75 * smoothstep(0.15, 0.9, sky));
        return (light * (0.012 + 0.9 * sky) + mix(colour, vec3(1.0), 0.7) * lamp * 0.45) * waterLook.x;
    }
`;

// How the light of the picture is put on the screen. Dye adds up without a limit, and a screen stops at
// 1: cut off there, everything brighter is one flat patch. Here the strongest channel is bent over before
// it gets there, so a bright part keeps its shape. The weakest keeps its share of it, so the colour stays as
// pure as it was, and the one between runs ahead (by HOT), so a strong colour gets hot on its way up, the way
// a flame or a neon tube does: blue turns electric, orange golden. What is far too bright pales towards white.
// Below KNEE nothing changes but the exposure.
const gradeSource = `
    uniform vec2 grade;     // x: exposure (config.BRIGHTNESS), y: how far the brightest dye pales (config.HIGHLIGHTS)

    const float KNEE = 0.45;
    const float HOT = 0.7;

    vec3 shoulder (vec3 v) {
        return mix(v, 1.0 - (1.0 - KNEE) * exp((KNEE - v) / (0.85 * (1.0 - KNEE))), step(KNEE, v));
    }

    vec3 onScreen (vec3 c) {
        c = max(c, 0.0) * grade.x;
        float high = max(max(c.r, max(c.g, c.b)), 0.0001), low = min(c.r, min(c.g, c.b));
        float v = shoulder(vec3(high)).r;
        vec3 hue = (c - low) / max(high - low, 0.0001);         // 0 for the weakest channel, 1 for the strongest
        hue = mix(hue, shoulder(hue * high) / v, HOT);
        vec3 colour = v * mix(vec3(low / high), vec3(1.0), hue);
        return mix(colour, vec3(v), grade.y * smoothstep(1.0, 4.5, high));
    }
`;

const displayShaderSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uTexture;
    uniform sampler2D uBloom;
    uniform sampler2D uSunrays;
    uniform sampler2D uDithering;
    uniform vec2 ditherScale;
    uniform vec2 texelSize;
    uniform float gain;     // how strong the dye is shown (dyeGain)
    ${gradeSource}

    vec3 linearToGamma (vec3 color) {
        color = max(color, vec3(0));
        return max(1.055 * pow(color, vec3(0.416666667)) - 0.055, vec3(0));
    }

    // WATER: the picture lies under the surface of a pond (see WATER) and is seen through it, shifted
    // by the slope of the water above it; the surface itself is added on top (waterLight).
    #ifdef WATER
    ${waterSurfaceSource}
    #define AT(uv) ((uv) - bend)
    #else
    #define AT(uv) (uv)
    #endif

    void main () {
    #ifdef WATER
        vec2 slope = waterSlope(vUv);
        vec2 bend = slope * waterTexel * waterLook.z;
    #endif
        vec3 c = gain * texture2D(uTexture, AT(vUv)).rgb;

    #ifdef SHADING
        vec3 lc = texture2D(uTexture, AT(vL)).rgb;
        vec3 rc = texture2D(uTexture, AT(vR)).rgb;
        vec3 tc = texture2D(uTexture, AT(vT)).rgb;
        vec3 bc = texture2D(uTexture, AT(vB)).rgb;

        float dx = length(rc) - length(lc);
        float dy = length(tc) - length(bc);

        vec3 n = normalize(vec3(dx, dy, length(texelSize)));
        vec3 l = vec3(0.0, 0.0, 1.0);

        float diffuse = clamp(dot(n, l) + 0.7, 0.7, 1.0);
        c *= diffuse;
    #endif

    #ifdef BLOOM
        vec3 bloom = gain * texture2D(uBloom, vUv).rgb;
    #endif

    #ifdef SUNRAYS
        float sunrays = texture2D(uSunrays, vUv).r;
        c *= sunrays;
    #ifdef BLOOM
        bloom *= sunrays;
    #endif
    #endif

    #ifdef BLOOM
        float noise = texture2D(uDithering, vUv * ditherScale).r;
        noise = noise * 2.0 - 1.0;
        bloom += noise / 255.0;
        bloom = linearToGamma(bloom);
        c += bloom;
    #endif

    #ifdef WATER
        c += waterLight(slope, vUv, c);
    #endif

    #ifndef UNGRADED        // UNGRADED: the light itself, for the paper to turn into ink (see finishShaderSource)
        c = onScreen(c);
    #endif
        float a = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c, a);
    }
`;

// ============================================================
// SURFACE MATERIALS (config.MATERIAL → SURFACES)
// Alternative display shader: instead of glowing pigment, the dye is read as
// the thickness of a liquid film. Screen-space normals come from the density
// gradient and the surface mirrors a small procedural studio (graded sky, an
// overhead softbox, a warm and a cool side strip).
//   CHROME — high Fresnel reflectance, no body colour: liquid metal
//   OIL    — low reflectance, body lit through a thin-film interference
//            palette that cycles with film thickness and viewing angle
// Output is premultiplied (rgb * mask, mask), so it blends over the
// background colour exactly like the default display pass.
// ============================================================
const surfaceShaderSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uTexture;
    uniform float aspectRatio;
    uniform float gain;     // how thick a unit of dye is
    uniform float relief;
    uniform float tint;
    uniform vec4 surface;   // x: Fresnel F0, y: body gain, z: thin-film amount, w: environment gain

    // WATER: with the pond on (see WATER) the liquid covers the screen and ripples the way the pond does
    #ifdef WATER
    uniform sampler2D uWater;
    uniform vec2 waterTexel;
    uniform vec4 waterLook;
    #endif

    float thickness (vec3 c) {
        return gain * max(c.r, max(c.g, c.b));
    }

    vec3 sky (vec3 r) {
        return mix(vec3(0.02, 0.022, 0.03), vec3(0.42, 0.47, 0.58), smoothstep(-0.4, 1.0, r.y * 0.6 + r.z * 0.5));
    }

    vec3 studio (vec3 r) {
        vec3 c = sky(r);
        c += vec3(2.8, 2.7, 2.6) * smoothstep(0.26, 0.40, r.y) * (1.0 - smoothstep(0.62, 0.78, r.y)) * (1.0 - smoothstep(0.5, 0.9, abs(r.x)));
        c += vec3(1.7, 0.95, 0.5) * smoothstep(0.42, 0.60, r.x) * (1.0 - smoothstep(0.8, 0.96, r.x)) * (1.0 - smoothstep(0.1, 0.6, abs(r.y)));
        c += vec3(0.3, 0.65, 1.5) * (1.0 - smoothstep(-0.68, -0.48, r.x)) * (1.0 - smoothstep(0.0, 0.5, abs(r.y + 0.1)));
        return c;
    }

    void main () {
        vec3 dye = texture2D(uTexture, vUv).rgb;
        float d = thickness(dye);
        dye *= gain;

        // Sobel gradient over the 8 neighbours: a plain 4-tap difference turns
        // fine turbulence into crinkled foil instead of a liquid surface.
        vec2 e = vec2(vR.x - vUv.x, vT.y - vUv.y);
        float tl = thickness(texture2D(uTexture, vUv + vec2(-e.x, e.y)).rgb);
        float tc = thickness(texture2D(uTexture, vT).rgb);
        float tr = thickness(texture2D(uTexture, vUv + e).rgb);
        float ml = thickness(texture2D(uTexture, vL).rgb);
        float mr = thickness(texture2D(uTexture, vR).rgb);
        float bl = thickness(texture2D(uTexture, vUv - e).rgb);
        float bc = thickness(texture2D(uTexture, vB).rgb);
        float br = thickness(texture2D(uTexture, vUv + vec2(e.x, -e.y)).rgb);
        float dx = ((tl + 2.0 * ml + bl) - (tr + 2.0 * mr + br)) * 0.25;
        float dy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * 0.25;
    #ifdef WATER
        float wl = texture2D(uWater, vUv - vec2(waterTexel.x, 0.0)).r;
        float wr = texture2D(uWater, vUv + vec2(waterTexel.x, 0.0)).r;
        float wb = texture2D(uWater, vUv - vec2(0.0, waterTexel.y)).r;
        float wt = texture2D(uWater, vUv + vec2(0.0, waterTexel.y)).r;
        vec3 n = normalize(vec3(dx * relief + (wl - wr) * waterLook.y * waterLook.x, dy * relief + (wb - wt) * waterLook.y * waterLook.x, 1.0));
        dye += vec3(0.25 * waterLook.x);            // the liquid is everywhere, as thick as a quarter of the brightest dye
        d += 0.25 * waterLook.x;
    #else
        vec3 n = normalize(vec3(dx * relief, dy * relief, 1.0));
    #endif

        // Slightly off-axis camera, so flat areas still pick up a gradient across the screen.
        vec2 p = (vUv - 0.5) * vec2(aspectRatio, 1.0);
        vec3 v = normalize(vec3(-p * 0.55, 1.0));
        vec3 r = reflect(-v, n);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = surface.x + (1.0 - surface.x) * pow(1.0 - ndv, 5.0);

        vec3 film = 0.5 + 0.5 * cos(6.2831853 * (d * 1.1 + 0.2 + (1.0 - ndv) * 1.4 + vec3(0.0, 0.33, 0.67)));
        film = mix(vec3(dot(film, vec3(0.333))), film, 0.85);
        float light = 0.25 + 1.5 * dot(sky(r), vec3(0.333));
        vec3 body = mix(vec3(1.0), film, surface.z) * light * surface.y;

        vec3 c = body + studio(r) * fresnel * surface.w;
        c *= mix(vec3(1.0), dye / max(d, 0.001), tint);
        c = 1.0 - exp(-c);

        float mask = smoothstep(0.012, 0.07, d);
        gl_FragColor = vec4(c * mask, mask);
    }
`;

const SURFACES = {
    CHROME: { fresnel: 0.90, body: 0.0, film: 0.0, env: 1.0 },
    OIL:    { fresnel: 0.06, body: 1.0, film: 1.0, env: 1.6 },
};

// ============================================================
// SHADER FILTERS (filterState.name → SHADER_FILTERS)
// Post-process passes that have to re-sample the finished picture, which the
// CSS / SVG filters cannot do. render() draws the scene into an off-screen
// target first, then one of these variants draws it onto the canvas:
//   FLUTED   — fluted (reeded) glass: periodic cylindrical ribs act as lenses,
//              R/G/B refract by different amounts, every rib catches a highlight
//   HALFTONE — print screen: a rotated dot grid whose dot SIZE follows brightness
//   ASCII    — monospace glyph grid, each cell picks a glyph from a density ramp
//   DITHER   — 1-bit ordered (Bayer 8×8) dithering in chunky pixels
// amount = filter intensity (1.0 at the default 50), cell = feature size in px.
// ============================================================
// PAPER: the same filters over the paper material print in ink, so they go by how much light the sheet has
// lost: HALFTONE's dots grow with the ink, ASCII's glyphs get heavier with it, DITHER's pixels are ink or not.
const SHEET = 'vec3(0.953, 0.925, 0.863)';          // the colour of the paper (body.on-paper in index.html)
const filterShaderSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uScene;
    uniform sampler2D uGlyphs;
    uniform vec2 resolution;
    uniform float amount;
    uniform float cell;
    uniform float glyphCount;

    const vec3 CREAM = vec3(0.992, 0.988, 0.988);   // --canvas
    const vec3 INK = vec3(0.125, 0.114, 0.114);     // --ink

    float brightness (vec3 c) {
        return max(c.r, max(c.g, c.b));
    }

    #ifdef PAPER
    const vec3 SHEET = ${SHEET};
    // how much ink is on the paper here, 0..1 ...
    float inked (vec3 c) {
        return clamp(1.15 * (0.94 - dot(c, vec3(0.3, 0.59, 0.11)) / dot(SHEET, vec3(0.3, 0.59, 0.11))), 0.0, 1.0);
    }
    // ... and which: what it takes from the light, as strong as it gets
    vec3 pureInk (vec3 c) {
        vec3 taken = -log(clamp(c / SHEET, 0.02, 1.0));
        return SHEET * exp(-2.6 * taken / max(brightness(taken), 0.05));
    }
    #endif

    #ifdef DITHER
    float bayer2 (vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
    float bayer4 (vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    float bayer8 (vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
    #endif

    void main () {
    #ifdef FLUTED
        float f = fract(vUv.x * resolution.x / cell) - 0.5;         // -0.5 .. 0.5 across one rib
        float slope = sin(f * 3.14159265);                           // surface slope of a convex rib
        vec2 bend = vec2(slope * 0.55 * amount * cell / resolution.x, 0.0);
        vec3 c = vec3(0.0);
        for (int i = 0; i < 3; i++) {                                // 3 taps per channel: dispersion + a little blur
            float k = 0.85 + 0.15 * float(i);
            c.r += texture2D(uScene, vUv + bend * k * 0.82).r;
            c.g += texture2D(uScene, vUv + bend * k).g;
            c.b += texture2D(uScene, vUv + bend * k * 1.18).b;
        }
        c /= 3.0;
        float glass = min(amount, 1.2);
        vec3 n = normalize(vec3(slope * 1.3, 0.0, 1.0));
        float spec = pow(max(dot(n, normalize(vec3(-0.55, 0.25, 0.8))), 0.0), 60.0);
        c += 0.9 * glass * spec * (0.25 + 0.75 * brightness(c));     // highlight line on every rib
        c *= 1.0 - 0.28 * glass * smoothstep(0.36, 0.5, abs(f));     // grooves between ribs
        gl_FragColor = vec4(c, 1.0);
    #endif

    #ifdef HALFTONE
        const float CA = 0.8660254;                                  // 30° screen angle
        const float SA = 0.5;
        vec2 frag = vUv * resolution;
        vec2 g = vec2(CA * frag.x + SA * frag.y, CA * frag.y - SA * frag.x) / cell;
        vec2 f = fract(g) - 0.5;
        vec2 centre = (floor(g) + 0.5) * cell;
        vec3 c = texture2D(uScene, vec2(CA * centre.x - SA * centre.y, SA * centre.x + CA * centre.y) / resolution).rgb;
    #ifdef PAPER
        float v = inked(c);
    #else
        float v = brightness(c);
    #endif
        float radius = sqrt(v) * (0.30 + 0.32 * amount);              // dot size follows brightness
        float edge = 0.9 / cell;
        float disc = (1.0 - smoothstep(radius - edge, radius + edge, length(f))) * smoothstep(0.0, 0.03, v);
    #ifdef PAPER
        gl_FragColor = vec4(mix(SHEET, pureInk(c), disc), 1.0);
    #else
        vec3 ink = mix(c / max(v, 0.0001), vec3(1.0), 0.12) * (0.75 + 0.35 * v);
        gl_FragColor = vec4(ink * disc, 1.0);
    #endif
    #endif

    #ifdef ASCII
        vec2 size = vec2(cell * 0.5, cell);                          // monospace cell, 1 : 2
        vec2 frag = vUv * resolution;
        vec2 id = floor(frag / size);
        vec2 cuv = fract(frag / size);
        vec2 centre = (id + 0.5) * size / resolution;
        vec2 q = 0.25 * size / resolution;
        vec3 c = 0.25 * (texture2D(uScene, centre + q).rgb + texture2D(uScene, centre - q).rgb
                       + texture2D(uScene, centre + vec2(q.x, -q.y)).rgb + texture2D(uScene, centre + vec2(-q.x, q.y)).rgb);
    #ifdef PAPER
        float v = inked(c);
    #else
        float v = brightness(c);
    #endif
        // a dark cell stays blank, so the ground stays black; the rest climb the ramp from the lightest glyph
        float t = clamp((v - 0.07) / 0.93, 0.0, 0.999);
        float index = v < 0.07 ? 0.0 : 1.0 + floor(pow(t, 1.6) * (glyphCount - 1.0));
        float glyph = texture2D(uGlyphs, vec2((index + cuv.x) / glyphCount, cuv.y)).r;
        // the glyph takes the colour of its cell at full saturation, lifted so that dim cells still show their hue;
        // the intensity knob fades it towards cream below the default (50 = all colour, 0 = cream on black)
    #ifdef PAPER
        gl_FragColor = vec4(mix(SHEET, mix(INK, pureInk(c), clamp(amount, 0.0, 1.0)), glyph), 1.0);
    #else
        vec3 tinted = c / max(v, 0.0001) * (0.6 + 0.5 * v);
        gl_FragColor = vec4(mix(CREAM, tinted, clamp(amount, 0.0, 1.0)) * glyph, 1.0);
    #endif
    #endif

    #ifdef DITHER
        vec2 id = floor(vUv * resolution / cell);
        vec3 c = texture2D(uScene, (id + 0.5) * cell / resolution).rgb;
    #ifdef PAPER
        float on = step(bayer8(id) + 0.0078125, inked(c));
        gl_FragColor = vec4(mix(SHEET, mix(INK, pureInk(c), clamp(amount * 0.5, 0.0, 1.0)), on), 1.0);
    #else
        float v = brightness(c);
        float on = step(bayer8(id) + 0.0078125, v);
        vec3 lit = mix(CREAM, mix(CREAM, c / max(v, 0.0001), 0.85), clamp(amount * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(mix(INK, lit, on), 1.0);
    #endif
    #endif
    }
`;

// keyword: variant of filterShaderSource. Feature size in CSS px = size + filterState.scale × step.
const SHADER_FILTERS = {
    REEDED:   { keyword: 'FLUTED',   size: 12, step: 0.52 },   // flute width  12..64, 38 at the default scale
    HALFTONE: { keyword: 'HALFTONE', size: 4,  step: 0.10 },   // dot pitch     4..14,  9
    ASCII:    { keyword: 'ASCII',    size: 8,  step: 0.24 },   // glyph height  8..32, 20
    DITHER:   { keyword: 'DITHER',   size: 1,  step: 0.04 },   // pixel size    1..5,   3
};

// ============================================================
// THE LAST STEP (drawFinish)
// What is done to the picture as a whole, whatever mode, material or effect drew it. renderScene()
// draws into an off-screen target then, this pass puts it on the screen, and a shader filter comes after.
//   MIRROR — config.COMPOSITION: the picture is seen through a kaleidoscope, mirrors standing round the
//            middle of the screen. Beyond its edge the picture goes on as its own mirror image.
//   PAPER  — config.MATERIAL: the picture's light is taken as ink on a sheet of xuan paper, the more light
//            the more ink. Ink takes away the light its colour lacks, so a blue dye writes in blue. It creeps
//            along the fibres, gathers where a wet edge dries, and the faintest wash breaks up on the grain.
//            The sheet itself lies still: it is drawn once (sheetShaderSource), and the mirrors stand under it.
// ============================================================
const finishShaderSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uPicture;
    uniform float aspectRatio;

    #ifdef MIRROR
    uniform vec3 mirror;    // x: the angle between two mirrors, y: how far they have turned, z: the direction in the picture they show
    vec2 place (vec2 uv) {
        vec2 p = (uv - 0.5) * vec2(aspectRatio, 1.0);
        float a = mod(atan(p.y, p.x + 0.000001) - mirror.y, 2.0 * mirror.x);
        a = abs(a - mirror.x) + mirror.z;
        p = length(p) * vec2(cos(a), sin(a)) / vec2(aspectRatio, 1.0) + 0.5;
        return 1.0 - abs(1.0 - mod(p, 2.0));
    }
    #else
    #define place(uv) (uv)
    #endif

    #ifdef PAPER
    uniform sampler2D uSheet;       // r: how readily the paper takes ink here, g: how light it is, ba: where along the fibres the ink came from
    uniform vec2 dot720;            // 1/720 of the screen's height, in screen fractions: the paper's unit
    uniform float ink;              // how much ink a unit of light is

    const vec3 SHEET = ${SHEET};

    float brightest (vec3 c) { return max(c.r, max(c.g, c.b)); }
    float inkAt (vec2 uv) { return ink * max(brightest(texture2D(uPicture, place(uv)).rgb), 0.0); }
    #endif

    void main () {
    #ifdef PAPER
        vec4 sheet = texture2D(uSheet, vUv);
        vec2 uv = vUv + (sheet.ba - 0.47) * 3.5 * dot720, e = 2.2 * dot720;
        vec3 c = ink * max(texture2D(uPicture, place(uv)).rgb, 0.0);
        float m = brightest(c);
        float around = 0.25 * (inkAt(uv + vec2(e.x, 0.0)) + inkAt(uv - vec2(e.x, 0.0)) + inkAt(uv + vec2(0.0, e.y)) + inkAt(uv - vec2(0.0, e.y)));
        float rim = clamp((m - around) / (m + 0.06), 0.0, 1.0);
        float d = m * (0.72 + 0.56 * sheet.r) * (1.0 + 2.6 * rim);
        d = 1.9 * (1.0 - exp(-1.25 * d));                               // the paper is full at some point
        d *= smoothstep(0.0, 0.10, m - 0.03 * sheet.r);
        vec3 hue = c / max(m, 0.0001);
        float grey = min(hue.r, min(hue.g, hue.b));
        vec3 taken = mix((1.0 - hue) * 1.25 + 0.16, vec3(1.32, 1.28, 1.18), grey);      // colourless light is black ink, a little warm
        gl_FragColor = vec4(SHEET * (0.965 + 0.05 * sheet.g) * (0.985 + 0.03 * sheet.r) * exp(-1.45 * d * taken), 1.0);
    #else
        gl_FragColor = vec4(texture2D(uPicture, place(vUv)).rgb, 1.0);
    #endif
    }
`;

const sheetShaderSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform vec2 size;      // of the sheet, in 1/720 of its height
    uniform float from;     // where it begins: a long one is made piece by piece (see SCROLL)

    float hash (vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise (vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float cloud (vec2 p) {
        float sum = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { sum += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
        return sum;
    }

    void main () {
        vec2 p = vUv * size;
        p.x = 2160.0 - abs(mod(p.x + from, 4320.0) - 2160.0);       // (turned round at every 2160, or the numbers get too large for the noise)
        float fibres = 0.5 * noise(vec2(p.x * 0.05 + 6.0 * cloud(p * 0.03), p.y * 0.9)) + 0.5 * noise(vec2(p.x * 0.9, p.y * 0.05 + 6.0 * cloud(p * 0.03 + 9.0)));
        gl_FragColor = vec4(cloud(p * 0.55), fibres, cloud(p * 0.09), cloud(p * 0.09 + 31.0));
    }
`;

const PAPER = {
    INK: 1.3,               // how much ink a unit of light is, times the mode's brightness
};

// ============================================================
// COMPOSITION — how the picture is laid out on the screen (config.COMPOSITION)
//   PLAIN  — as the mode draws it
//   MIRROR — seen through a kaleidoscope that turns slowly (see drawFinish)
//   PUSH   — the viewer flies into it: everything on the screen grows away from the middle and turns a
//            little, faster on every kick. The dye itself is carried, in the step that moves it with the
//            fluid (carry in advectionShader), so the next hit is drawn into a picture that is already on
//            its way out. The pond is carried too (see stepWater), and so is what a ring drew a frame ago
//            (see runRipples). Dye needs time to get from the middle to the edge, so in PUSH it fades
//            slower than the mode has it; but it thins as the picture grows, so a kick clears the way for
//            what it draws. More dye is on the screen then, and it is shown as much darker (dyeGain).
// (Declared here because the first frame is drawn before that part of the file is reached.)
// ============================================================
const COMPOSITIONS = ['PLAIN', 'MIRROR', 'PUSH'];
const MIRROR = {
    TURN: 0.1,              // how fast the mirrors turn, radians a second
    DRIFT: 0.3,             // how far the direction they look in swings to either side, radians
};
const PUSH = {
    PACE: [0.45, 1.9],      // how fast the picture grows: e-folds a second between the hits, and that much more at the top of a kick
    TURN: [0.1, 0.24],      // and turns, radians a second
    FADE: 1.0,              // how fast the dye fades (see config.DENSITY_DISSIPATION) ...
    THIN: 0.7,              // ... and how much faster for every e-fold a second of growth; never faster than the mode has it
};
const composition = {
    turned: 0,              // how far the mirrors have turned
    pace: 0,                // PUSH: how fast the picture is growing, e-folds a second
    grow: 1, turn: 0,       // how much it grew and turned in the last step
    level: 1,               // how much more dye is on the screen than without PUSH
};

// How fast the dye fades.
function dyeFade () {
    return config.COMPOSITION === 'PUSH' ? Math.min(config.DENSITY_DISSIPATION, PUSH.FADE + PUSH.THIN * composition.pace) : config.DENSITY_DISSIPATION;
}
// How strong it is shown.
function dyeGain () {
    return Math.pow(composition.level, -0.9);
}

// One frame of the composition.
function stepComposition (dt) {
    const C = composition, audio = window.__audio, R = audio && audio.ready && audio.mainRhythm;
    const speed = config.COMPOSITION_SPEED, kick = R ? Math.min(1.2, R.low.env) : 0, on = config.COMPOSITION === 'PUSH';
    C.turned = (C.turned + MIRROR.TURN * speed * dt) % (2 * Math.PI);
    // while the music builds up nothing comes nearer; everything is drawn in towards the middle, and flies apart again after (see BUILD-UP)
    const G = gathering, held = G ? 1 - 0.9 * G.depth : 1;
    C.pace = on ? (PUSH.PACE[0] + PUSH.PACE[1] * kick) * speed * held : 0;
    C.grow = 1 + (C.pace + (G ? G.pace : 0)) * dt;
    C.turn = (on ? (PUSH.TURN[0] + PUSH.TURN[1] * kick) * speed * held * dt : 0) + (G ? G.turn * dt : 0);
    // what is drawn all the time and fades at one rate settles at a level; fading slower, it climbs to another
    C.level += (config.DENSITY_DISSIPATION - dyeFade() * C.level) * dt;
}

// PUSH, for a shader that looks up where a point was before the last step: that, from the middle of the
// screen, is the point itself plus this matrix (by columns) times it.
function carryUniform () {
    const C = composition, wide = canvas.width / canvas.height, c = Math.cos(C.turn) / C.grow, s = Math.sin(C.turn) / C.grow;
    return C.grow === 1 ? [0, 0, 0, 0] : [c - 1, -s * wide, s / wide, c - 1];
}
// ... and the other way: where a point of the picture before the last step is now.
function carried (x, y) {
    const C = composition, wide = canvas.width / canvas.height, c = Math.cos(C.turn) * C.grow, s = Math.sin(C.turn) * C.grow;
    x = (x - 0.5) * wide; y -= 0.5;
    return [0.5 + (c * x - s * y) / wide, 0.5 + s * x + c * y];
}

const bloomPrefilterShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTexture;
    uniform vec3 curve;
    uniform float threshold;

    void main () {
        vec3 c = texture2D(uTexture, vUv).rgb;
        float br = max(c.r, max(c.g, c.b));
        float rq = clamp(br - curve.x, 0.0, curve.y);
        rq = curve.z * rq * rq;
        c *= max(rq, br - threshold) / max(br, 0.0001);
        gl_FragColor = vec4(c, 0.0);
    }
`);

const bloomBlurShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uTexture;

    void main () {
        vec4 sum = vec4(0.0);
        sum += texture2D(uTexture, vL);
        sum += texture2D(uTexture, vR);
        sum += texture2D(uTexture, vT);
        sum += texture2D(uTexture, vB);
        sum *= 0.25;
        gl_FragColor = sum;
    }
`);

const bloomFinalShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uTexture;
    uniform float intensity;

    void main () {
        vec4 sum = vec4(0.0);
        sum += texture2D(uTexture, vL);
        sum += texture2D(uTexture, vR);
        sum += texture2D(uTexture, vT);
        sum += texture2D(uTexture, vB);
        sum *= 0.25;
        gl_FragColor = sum * intensity;
    }
`);

const sunraysMaskShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTexture;

    void main () {
        vec4 c = texture2D(uTexture, vUv);
        float br = max(c.r, max(c.g, c.b));
        c.a = 1.0 - min(max(br * 20.0, 0.0), 0.8);
        gl_FragColor = c;
    }
`);

const sunraysShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTexture;
    uniform float weight;

    #define ITERATIONS 16

    void main () {
        float Density = 0.3;
        float Decay = 0.95;
        float Exposure = 0.7;

        vec2 coord = vUv;
        vec2 dir = vUv - 0.5;

        dir *= 1.0 / float(ITERATIONS) * Density;
        float illuminationDecay = 1.0;

        float color = texture2D(uTexture, vUv).a;

        for (int i = 0; i < ITERATIONS; i++)
        {
            coord -= dir;
            float col = texture2D(uTexture, coord).a;
            color += col * illuminationDecay * weight;
            illuminationDecay *= Decay;
        }

        gl_FragColor = vec4(color * Exposure, 0.0, 0.0, 1.0);
    }
`);

const splatShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTarget;
    uniform float aspectRatio;
    uniform vec3 color;
    uniform vec2 point;
    uniform float radius;

    void main () {
        vec2 p = vUv - point.xy;
        p.x *= aspectRatio;
        vec3 splat = exp(-dot(p, p) / radius) * color;
        vec3 base = texture2D(uTarget, vUv).xyz;
        gl_FragColor = vec4(base + splat, 1.0);
    }
`);

// Draws a whole raindrop-ripple ring in ONE pass: a gaussian annulus of dye,
// or (velocityPass=1) a radial outward push along that annulus. Replaces the
// 20–48 individual splats (40–96 fullscreen blits) a JS-loop ring needed.
// Distances are measured in aspect-corrected space (p.x *= aspectRatio), so
// the ring is a true circle on screen for any canvas shape; the velocity
// x-component is divided back so the push is even in every direction.
const ringSplatShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTarget;
    uniform float aspectRatio;
    uniform vec3 color;
    uniform vec2 point;
    uniform float radius;       // ring radius, in height-fraction units
    uniform float thickness;    // gaussian variance of the annulus cross-section
    uniform float velocityPass; // 1.0 = write radial push, 0.0 = write dye color
    uniform float force;

    void main () {
        vec2 p = vUv - point.xy;
        p.x *= aspectRatio;
        float d = length(p);
        float band = d - radius;
        float ring = exp(-band * band / thickness);
        vec2 dir = p / max(d, 0.0001);
        vec3 radial = vec3(dir.x / aspectRatio, dir.y, 0.0) * force;
        vec3 add = mix(color, radial, velocityPass) * ring;
        vec3 base = texture2D(uTarget, vUv).xyz;
        gl_FragColor = vec4(base + add, 1.0);
    }
`);

// Many shapes of dye in one pass. The choreographed modes (see RIGS) draw dozens of shapes a
// frame — a travelling ripple is drawn again on every frame of its life — and a blit for each
// would copy the whole dye buffer every time. The same source is compiled once per kind of shape:
//   DOT   a soft round spot                      shape = x, y, variance
//   RING  a ripple and the lobes trailing it     shape = x, y, radius, reach   tint.a = variance      extra = gap, three lobe weights
//   BELL  a jellyfish, seen from the side        shape = x, y, radius          tint.a = contraction   extra = up.x, up.y, tentacle sway
// The bell is the upper half of a ring (the dome) with a faint glow inside, a soft line closing
// it underneath (the rim) and two tentacle roots below that; contracted, it is narrower and taller.
// A pixel a shape does not reach skips it, so a frame full of small shapes stays cheap.
const STAMP_BATCH = Math.max(1, Math.min(8, Math.floor((gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) - 8) / 3)));
const stampSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uTarget;
    uniform float aspectRatio;
    uniform int count;
    uniform vec4 shape[${STAMP_BATCH}];
    uniform vec4 tint[${STAMP_BATCH}];
    uniform vec4 extra[${STAMP_BATCH}];
    uniform vec4 clip;          // x0, y0, x1, y1: the part of the screen these shapes may colour (see stampClip)

    void main () {
        vec3 sum = vec3(0.0);
        for (int i = 0; i < ${STAMP_BATCH}; i++) {
            if (i >= count) break;
            vec4 s = shape[i];
            vec2 p = vUv - s.xy;
            p.x *= aspectRatio;
        #ifdef DOT
            float d2 = dot(p, p);
            if (d2 > 12.0 * s.z) continue;
            sum += tint[i].rgb * exp(-d2 / s.z);
        #else
        #ifdef RING
            vec4 e = extra[i];
            float v = tint[i].a;
            float b0 = length(p) - s.z;
            if (b0 > s.w + max(0.0, -3.0 * e.x) || b0 < -3.0 * max(0.0, e.x) - s.w) continue;     // a ring that shrinks trails outside
            float b1 = b0 + e.x, b2 = b1 + e.x, b3 = b2 + e.x;
            sum += tint[i].rgb * (exp(-b0 * b0 / v) + e.y * exp(-b1 * b1 / v) + e.z * exp(-b2 * b2 / v) + e.w * exp(-b3 * b3 / v));
        #else
            vec4 e = extra[i];
            float squeeze = tint[i].a;
            vec2 q = vec2(p.x * e.y - p.y * e.x, p.x * e.x + p.y * e.y) / s.z;         // across, along, in bell radii
            if (dot(q, q) > 7.0) continue;
            vec2 root = vec2(abs(q.x - e.z) - 0.5, q.y + 0.45);
            q /= vec2(1.0 - 0.3 * squeeze, 1.0 + 0.3 * squeeze);
            float d = length(q);
            float dome = smoothstep(-0.35, 0.1, q.y);
            float edge = exp(-(d - 1.0) * (d - 1.0) / 0.03);
            float body = 0.3 * exp(-d * d / 0.55);
            float rim = 0.5 * exp(-(q.y + 0.1) * (q.y + 0.1) / 0.02) * (1.0 - smoothstep(0.6, 1.15, abs(q.x)));
            sum += tint[i].rgb * ((edge + body) * dome + rim + 0.5 * exp(-dot(root, root) / 0.05));
        #endif
        #endif
        }
        vec2 inside = step(clip.xy, vUv) * step(vUv, clip.zw);
        gl_FragColor = vec4(texture2D(uTarget, vUv).rgb + sum * (inside.x * inside.y), 1.0);
    }
`;
const STAMP_DOT = 0, STAMP_RING = 1, STAMP_BELL = 2;
const stampShaders = ['DOT', 'RING', 'BELL'].map(kind => compileShader(gl.FRAGMENT_SHADER, stampSource, [kind]));

const advectionShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uVelocity;
    uniform sampler2D uSource;
    uniform vec2 texelSize;
    uniform vec2 dyeTexelSize;
    uniform float dt;
    uniform float dissipation;
    uniform vec4 carry;     // the picture as a whole carried along (see PUSH): where a point's dye was, from the middle, less where the point is; 0 for not at all

    vec4 bilerp (sampler2D sam, vec2 uv, vec2 tsize) {
        vec2 st = uv / tsize - 0.5;

        vec2 iuv = floor(st);
        vec2 fuv = fract(st);

        vec4 a = texture2D(sam, (iuv + vec2(0.5, 0.5)) * tsize);
        vec4 b = texture2D(sam, (iuv + vec2(1.5, 0.5)) * tsize);
        vec4 c = texture2D(sam, (iuv + vec2(0.5, 1.5)) * tsize);
        vec4 d = texture2D(sam, (iuv + vec2(1.5, 1.5)) * tsize);

        return mix(mix(a, b, fuv.x), mix(c, d, fuv.x), fuv.y);
    }

    void main () {
    #ifdef MANUAL_FILTERING
        vec2 coord = vUv - dt * bilerp(uVelocity, vUv, texelSize).xy * texelSize;
        coord += mat2(carry.xy, carry.zw) * (coord - 0.5);
        vec4 result = bilerp(uSource, coord, dyeTexelSize);
    #else
        vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
        coord += mat2(carry.xy, carry.zw) * (coord - 0.5);
        vec4 result = texture2D(uSource, coord);
    #endif
        float decay = 1.0 + dissipation * dt;
        gl_FragColor = result / decay;
    }`,
    ext.supportLinearFiltering ? null : ['MANUAL_FILTERING']
);

const divergenceShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    varying highp vec2 vL;
    varying highp vec2 vR;
    varying highp vec2 vT;
    varying highp vec2 vB;
    uniform sampler2D uVelocity;

    void main () {
        float L = texture2D(uVelocity, vL).x;
        float R = texture2D(uVelocity, vR).x;
        float T = texture2D(uVelocity, vT).y;
        float B = texture2D(uVelocity, vB).y;

        vec2 C = texture2D(uVelocity, vUv).xy;
        if (vL.x < 0.0) { L = -C.x; }
        if (vR.x > 1.0) { R = -C.x; }
        if (vT.y > 1.0) { T = -C.y; }
        if (vB.y < 0.0) { B = -C.y; }

        float div = 0.5 * (R - L + T - B);
        gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
    }
`);

const curlShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    varying highp vec2 vL;
    varying highp vec2 vR;
    varying highp vec2 vT;
    varying highp vec2 vB;
    uniform sampler2D uVelocity;

    void main () {
        float L = texture2D(uVelocity, vL).y;
        float R = texture2D(uVelocity, vR).y;
        float T = texture2D(uVelocity, vT).x;
        float B = texture2D(uVelocity, vB).x;
        float vorticity = R - L - T + B;
        gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
    }
`);

const vorticityShader = compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uVelocity;
    uniform sampler2D uCurl;
    uniform float curl;
    uniform float dt;

    void main () {
        float L = texture2D(uCurl, vL).x;
        float R = texture2D(uCurl, vR).x;
        float T = texture2D(uCurl, vT).x;
        float B = texture2D(uCurl, vB).x;
        float C = texture2D(uCurl, vUv).x;

        vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
        force /= length(force) + 0.0001;
        force *= curl * C;
        force.y *= -1.0;

        vec2 velocity = texture2D(uVelocity, vUv).xy;
        velocity += force * dt;
        velocity = min(max(velocity, -1000.0), 1000.0);
        gl_FragColor = vec4(velocity, 0.0, 1.0);
    }
`);

const pressureShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    varying highp vec2 vL;
    varying highp vec2 vR;
    varying highp vec2 vT;
    varying highp vec2 vB;
    uniform sampler2D uPressure;
    uniform sampler2D uDivergence;

    void main () {
        float L = texture2D(uPressure, vL).x;
        float R = texture2D(uPressure, vR).x;
        float T = texture2D(uPressure, vT).x;
        float B = texture2D(uPressure, vB).x;
        float C = texture2D(uPressure, vUv).x;
        float divergence = texture2D(uDivergence, vUv).x;
        float pressure = (L + R + B + T - divergence) * 0.25;
        gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
    }
`);

const gradientSubtractShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    precision mediump sampler2D;

    varying highp vec2 vUv;
    varying highp vec2 vL;
    varying highp vec2 vR;
    varying highp vec2 vT;
    varying highp vec2 vB;
    uniform sampler2D uPressure;
    uniform sampler2D uVelocity;

    void main () {
        float L = texture2D(uPressure, vL).x;
        float R = texture2D(uPressure, vR).x;
        float T = texture2D(uPressure, vT).x;
        float B = texture2D(uPressure, vB).x;
        vec2 velocity = texture2D(uVelocity, vUv).xy;
        velocity.xy -= vec2(R - L, T - B);
        gl_FragColor = vec4(velocity, 0.0, 1.0);
    }
`);

const blit = (() => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    return (target, clear = false) => {
        if (target == null)
        {
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
        else
        {
            gl.viewport(0, 0, target.width, target.height);
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        }
        if (clear)
        {
            gl.clearColor(0.0, 0.0, 0.0, 1.0);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        // CHECK_FRAMEBUFFER_STATUS();
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
})();

function CHECK_FRAMEBUFFER_STATUS () {
    let status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status != gl.FRAMEBUFFER_COMPLETE)
        console.trace("Framebuffer error: " + status);
}

let dye;
let velocity;
let divergence;
let curl;
let pressure;
let bloom;
let bloomFramebuffers = [];
let sunrays;
let sunraysTemp;

let ditheringTexture = createTextureAsync('LDR_LLL1_0.png');

const blurProgram            = new Program(blurVertexShader, blurShader);
const copyProgram            = new Program(baseVertexShader, copyShader);
const clearProgram           = new Program(baseVertexShader, clearShader);
const colorProgram           = new Program(baseVertexShader, colorShader);
const checkerboardProgram    = new Program(baseVertexShader, checkerboardShader);
const bloomPrefilterProgram  = new Program(baseVertexShader, bloomPrefilterShader);
const bloomBlurProgram       = new Program(baseVertexShader, bloomBlurShader);
const bloomFinalProgram      = new Program(baseVertexShader, bloomFinalShader);
const sunraysMaskProgram     = new Program(baseVertexShader, sunraysMaskShader);
const sunraysProgram         = new Program(baseVertexShader, sunraysShader);
const splatProgram           = new Program(baseVertexShader, splatShader);
const ringProgram            = new Program(baseVertexShader, ringSplatShader);
const stampPrograms          = stampShaders.map(shader => new Program(baseVertexShader, shader));
const stampsLinked           = stampPrograms.every(p => gl.getProgramParameter(p.program, gl.LINK_STATUS));
const advectionProgram       = new Program(baseVertexShader, advectionShader);
const divergenceProgram      = new Program(baseVertexShader, divergenceShader);
const curlProgram            = new Program(baseVertexShader, curlShader);
const vorticityProgram       = new Program(baseVertexShader, vorticityShader);
const pressureProgram        = new Program(baseVertexShader, pressureShader);
const gradienSubtractProgram = new Program(baseVertexShader, gradientSubtractShader);

const displayMaterial = new Material(baseVertexShader, displayShaderSource);
const surfaceMaterial = new Material(baseVertexShader, surfaceShaderSource);   // compiled on first use
const filterMaterial  = new Material(baseVertexShader, filterShaderSource);    // one variant per shader filter
const finishMaterial  = new Material(baseVertexShader, finishShaderSource);    // MIRROR, PAPER (see drawFinish)
const sheetMaterial   = new Material(baseVertexShader, sheetShaderSource);

let shaderFilter = null;   // active SHADER_FILTERS entry — kept in sync by applyFilter()
let sceneTarget = null;    // off-screen copy of the picture, exists only while a shader filter is on
let finishTarget = null;   // the same for drawFinish(): what it is given
let sheetTarget = null;    // the sheet of paper (see drawFinish)
let glyphAtlas = null;     // ASCII glyph ramp texture, built on first use
const linkStatus = new Map();       // WebGLProgram → did it link (see useVariant)
// glyphs of the ASCII filter: every printable character of a keyboard, put in order of how much ink
// each one has in the UI font when the atlas is drawn (see getGlyphAtlas)
const ASCII_RAMP = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

function initFramebuffers () {
    let simRes = getResolution(config.SIM_RESOLUTION);
    let dyeRes = getResolution(config.DYE_RESOLUTION);

    const texType = ext.halfFloatTexType;
    const rgba    = ext.formatRGBA;
    const rg      = ext.formatRG;
    const r       = ext.formatR;
    const filtering = ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST;

    gl.disable(gl.BLEND);

    if (dye == null)
        dye = createDoubleFBO(dyeRes.width, dyeRes.height, rgba.internalFormat, rgba.format, texType, filtering);
    else
        dye = resizeDoubleFBO(dye, dyeRes.width, dyeRes.height, rgba.internalFormat, rgba.format, texType, filtering);

    if (velocity == null)
        velocity = createDoubleFBO(simRes.width, simRes.height, rg.internalFormat, rg.format, texType, filtering);
    else
        velocity = resizeDoubleFBO(velocity, simRes.width, simRes.height, rg.internalFormat, rg.format, texType, filtering);

    divergence = createFBO      (simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);
    curl       = createFBO      (simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);
    pressure   = createDoubleFBO(simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);

    initBloomFramebuffers();
    initSunraysFramebuffers();
}

function initBloomFramebuffers () {
    let res = getResolution(config.BLOOM_RESOLUTION);

    const texType = ext.halfFloatTexType;
    const rgba = ext.formatRGBA;
    const filtering = ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST;

    bloom = createFBO(res.width, res.height, rgba.internalFormat, rgba.format, texType, filtering);

    bloomFramebuffers.length = 0;
    for (let i = 0; i < config.BLOOM_ITERATIONS; i++)
    {
        let width = res.width >> (i + 1);
        let height = res.height >> (i + 1);

        if (width < 2 || height < 2) break;

        let fbo = createFBO(width, height, rgba.internalFormat, rgba.format, texType, filtering);
        bloomFramebuffers.push(fbo);
    }
}

function initSunraysFramebuffers () {
    let res = getResolution(config.SUNRAYS_RESOLUTION);

    const texType = ext.halfFloatTexType;
    const r = ext.formatR;
    const filtering = ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST;

    sunrays     = createFBO(res.width, res.height, r.internalFormat, r.format, texType, filtering);
    sunraysTemp = createFBO(res.width, res.height, r.internalFormat, r.format, texType, filtering);
}

function createFBO (w, h, internalFormat, format, type, param) {
    gl.activeTexture(gl.TEXTURE0);
    let texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, param);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, param);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

    let fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);

    let texelSizeX = 1.0 / w;
    let texelSizeY = 1.0 / h;

    return {
        texture,
        fbo,
        width: w,
        height: h,
        texelSizeX,
        texelSizeY,
        attach (id) {
            gl.activeTexture(gl.TEXTURE0 + id);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            return id;
        }
    };
}

function createDoubleFBO (w, h, internalFormat, format, type, param) {
    let fbo1 = createFBO(w, h, internalFormat, format, type, param);
    let fbo2 = createFBO(w, h, internalFormat, format, type, param);

    return {
        width: w,
        height: h,
        texelSizeX: fbo1.texelSizeX,
        texelSizeY: fbo1.texelSizeY,
        get read () {
            return fbo1;
        },
        set read (value) {
            fbo1 = value;
        },
        get write () {
            return fbo2;
        },
        set write (value) {
            fbo2 = value;
        },
        swap () {
            let temp = fbo1;
            fbo1 = fbo2;
            fbo2 = temp;
        }
    }
}

function resizeFBO (target, w, h, internalFormat, format, type, param) {
    let newFBO = createFBO(w, h, internalFormat, format, type, param);
    copyProgram.bind();
    gl.uniform1i(copyProgram.uniforms.uTexture, target.attach(0));
    blit(newFBO);
    return newFBO;
}

function resizeDoubleFBO (target, w, h, internalFormat, format, type, param) {
    if (target.width == w && target.height == h)
        return target;
    target.read = resizeFBO(target.read, w, h, internalFormat, format, type, param);
    target.write = createFBO(w, h, internalFormat, format, type, param);
    target.width = w;
    target.height = h;
    target.texelSizeX = 1.0 / w;
    target.texelSizeY = 1.0 / h;
    return target;
}

function createTextureAsync (url) {
    let texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255]));

    let obj = {
        texture,
        width: 1,
        height: 1,
        attach (id) {
            gl.activeTexture(gl.TEXTURE0 + id);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            return id;
        }
    };

    let image = new Image();
    image.onload = () => {
        obj.width = image.width;
        obj.height = image.height;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    };
    image.src = url;

    return obj;
}

// The variant of the display shader for the settings as they are. wet: with the pond's surface in it (see WATER);
// light: the light the dye gives, for the paper — not fitted to the screen, and without the glow and the rays it
// would throw in the dark, which as ink would only soil the sheet (see drawFinish).
function displayKeywords (wet, light) {
    let keywords = [];
    if (config.SHADING) keywords.push("SHADING");
    if (config.BLOOM && !light) keywords.push("BLOOM");
    if (config.SUNRAYS && !light) keywords.push("SUNRAYS");
    if (wet) keywords.push("WATER");
    if (light) keywords.push("UNGRADED");
    return keywords;
}

function updateKeywords () {
    displayMaterial.setKeywords(displayKeywords(false));
}

// The part of the screen the music draws into. Null: all of it. Surround (see SURROUND) draws every
// effect up to three times — the middle of the mix, its left and its right — each in a part of the
// screen of its own: { x0, y0, w, h } is that part in screen fractions, fx / fy mirror it, and s
// scales sizes and pushes with it (a part half as high holds everything at half size). Everything
// the music draws goes through splat(), splatPush(), splatRing() and the stamps, which place it in
// the view; a layout asks viewAspect() for the shape it has to fill. (Declared here because the
// first splats are drawn right below.)
let stageView = null;
const WHOLE_SCREEN = { x0: 0, y0: 0, w: 1, h: 1, s: 1 };       // ... the view that is all of it, for what needs one
// The pond (see WATER), for the same reason: the first frame is drawn before that section is reached.
let water = null;           // { field, drops, amount, since, wet }: made when the first drop falls
let waterDisplay = null;    // whether the display shader links with the water in it (found out once)
// The liquid rings on the screen (see LIQUID): a mode's own, and any whose mode has just been left.
const liquids = [];
// The mountains (see LANDSCAPE): made when their mode is first played.
let land = null;
let pageLight = false;      // whether the page is dressed for a light picture (see tendPage)
let washing = null;         // the old picture, while the new one is washing it off (see WASH)
let gathering = null;       // how far the picture has drawn itself together, while the music builds up (see BUILD-UP)

updateKeywords();
initFramebuffers();
multipleSplats(parseInt(Math.random() * 20) + 5);

let lastUpdateTime = Date.now();
let colorUpdateTimer = 0.0;
let rigCurl = 0;            // extra vorticity a choreographed mode asks for this frame (see RIGS); read by step()
let frameTime = 1 / 60;     // how long this frame stands for, seconds (see calcDeltaTime)
let lastStepDt = 0;         // the time the dye last faded by, 0 while paused: lets a rig take back what it drew a frame ago
update();

function update () {
    const dt = calcDeltaTime();
    if (resizeCanvas())
        initFramebuffers();
    applyInputs();
    liquidTend(dt);
    landTend();
    tendPage();
    if (!config.PAUSED)
        step(dt);
    lastStepDt = config.PAUSED ? 0 : frameTime;
    render(null);
    if (washing) drawWash();
    if (gathering) drawBuild();
    requestAnimationFrame(update);
}

// The step the fluid moves by: no more than a sixtieth of a second, so on a slow machine it moves slower
// rather than in leaps. The music does not wait, and draws as much in a second there as anywhere (see
// rigFollow): so the dye has to fade by the time that really passed, or it piles up. That is frameTime,
// up to the longest frame Rhythm counts with.
function calcDeltaTime () {
    let now = Date.now();
    let dt = (now - lastUpdateTime) / 1000;
    frameTime = Math.min(dt, 0.1);
    dt = Math.min(dt, 0.016666);
    lastUpdateTime = now;
    return dt;
}

function resizeCanvas () {
    let width = scaleByPixelRatio(canvas.clientWidth);
    let height = scaleByPixelRatio(canvas.clientHeight);
    if (canvas.width != width || canvas.height != height) {
        canvas.width = width;
        canvas.height = height;
        return true;
    }
    return false;
}

function applyInputs () {
    if (splatStack.length > 0)
        multipleSplats(splatStack.pop());

    if (window.__audio && window.__audio.ready) {
        applyAudioInputs(window.__audio);
    }
}

function step (dt) {
    gl.disable(gl.BLEND);
    stepComposition(frameTime);

    curlProgram.bind();
    gl.uniform2f(curlProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(curlProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(curl);

    vorticityProgram.bind();
    gl.uniform2f(vorticityProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(vorticityProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(vorticityProgram.uniforms.uCurl, curl.attach(1));
    gl.uniform1f(vorticityProgram.uniforms.curl, config.CURL + rigCurl);
    gl.uniform1f(vorticityProgram.uniforms.dt, dt);
    blit(velocity.write);
    velocity.swap();

    divergenceProgram.bind();
    gl.uniform2f(divergenceProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(divergenceProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(divergence);

    clearProgram.bind();
    gl.uniform1i(clearProgram.uniforms.uTexture, pressure.read.attach(0));
    gl.uniform1f(clearProgram.uniforms.value, config.PRESSURE);
    blit(pressure.write);
    pressure.swap();

    pressureProgram.bind();
    gl.uniform2f(pressureProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(pressureProgram.uniforms.uDivergence, divergence.attach(0));
    for (let i = 0; i < config.PRESSURE_ITERATIONS; i++) {
        gl.uniform1i(pressureProgram.uniforms.uPressure, pressure.read.attach(1));
        blit(pressure.write);
        pressure.swap();
    }

    gradienSubtractProgram.bind();
    gl.uniform2f(gradienSubtractProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(gradienSubtractProgram.uniforms.uPressure, pressure.read.attach(0));
    gl.uniform1i(gradienSubtractProgram.uniforms.uVelocity, velocity.read.attach(1));
    blit(velocity.write);
    velocity.swap();

    advectionProgram.bind();
    gl.uniform2f(advectionProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    if (!ext.supportLinearFiltering)
        gl.uniform2f(advectionProgram.uniforms.dyeTexelSize, velocity.texelSizeX, velocity.texelSizeY);
    let velocityId = velocity.read.attach(0);
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velocityId);
    gl.uniform1i(advectionProgram.uniforms.uSource, velocityId);
    gl.uniform1f(advectionProgram.uniforms.dt, dt);
    gl.uniform1f(advectionProgram.uniforms.dissipation, config.VELOCITY_DISSIPATION);
    gl.uniform4f(advectionProgram.uniforms.carry, 0, 0, 0, 0);
    blit(velocity.write);
    velocity.swap();

    if (!ext.supportLinearFiltering)
        gl.uniform2f(advectionProgram.uniforms.dyeTexelSize, dye.texelSizeX, dye.texelSizeY);
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(advectionProgram.uniforms.uSource, dye.read.attach(1));
    gl.uniform1f(advectionProgram.uniforms.dissipation, dyeFade() * frameTime / Math.max(dt, 0.0001));     // the shader multiplies by dt
    gl.uniform4f(advectionProgram.uniforms.carry, ...carryUniform());
    blit(dye.write);
    dye.swap();

    stepWater(dt);
}

function render (target) {
    // The mirrors, the paper and the shader filters re-sample the finished picture, so the scene is drawn
    // off-screen first and the last pass that is on puts it on the canvas. The landscape is on paper already.
    const mountains = landShows(), light = lightShows(), paper = light && !mountains;
    const filter = target == null && shaderFilter && useVariant(filterMaterial, filterKeywords(shaderFilter, light)) ? shaderFilter : null;
    const mirrors = !mountains && config.COMPOSITION === 'MIRROR' && useVariant(finishMaterial, ['MIRROR']);      // (the landscape is mirrored in a lake of its own)
    const picture = filter ? sceneTarget = canvasTarget(sceneTarget) : target;
    if (mountains)
        drawAtPace(landPace, picture, drawLand);
    else if (paper || mirrors) {
        finishTarget = canvasTarget(finishTarget, paper);
        renderScene(finishTarget, paper);
        drawFinish(picture, paper, mirrors);
    } else
        renderScene(picture);
    if (filter)
        drawFilter(filter, light);
    if (target != null) return;
    if (!filter) sceneTarget = releaseTarget(sceneTarget);
    if (!paper && !mirrors) finishTarget = releaseTarget(finishTarget);
    if (!light && !mountains) sheetTarget = releaseTarget(sheetTarget);
}

// light: for the paper, which wants the light the dye gives, as strong as it is, on nothing (see displayKeywords)
function renderScene (target, light = false) {
    // CHROME / OIL replace the pigment pass; they take no bloom / sunrays input.
    let surface = SURFACES[config.MATERIAL];
    if (surface && !useVariant(surfaceMaterial, []))
        surface = null;

    if (!surface && !light) {
        if (config.BLOOM)
            applyBloom(dye.read, bloom);
        if (config.SUNRAYS) {
            applySunrays(dye.read, dye.write, sunrays);
            blur(sunrays, sunraysTemp, 1);
        }
    }

    if (target == null || !config.TRANSPARENT) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.BLEND);
    }
    else {
        gl.disable(gl.BLEND);
    }

    if (!config.TRANSPARENT)
        drawColor(target, light ? { r: 0, g: 0, b: 0 } : normalizeColor(config.BACK_COLOR));
    if (target == null && config.TRANSPARENT)
        drawCheckerboard(target);
    if (surface)
        drawSurface(target, surface);
    else
        drawDisplay(target, light);
    drawLiquids(target);
}

// Select (and on first use compile) a Material variant. Returns false if it
// failed to link on this GPU, so the caller can fall back to the plain picture
// instead of drawing a black frame.
function useVariant (material, keywords) {
    material.setKeywords(keywords);
    const program = material.activeProgram;
    if (!linkStatus.has(program))
        linkStatus.set(program, !!gl.getProgramParameter(program, gl.LINK_STATUS));
    return linkStatus.get(program);
}

// Programs that take a moment to compile: asked for the first time this is called, and there (true) once they are done,
// without a frame waiting for them where the browser can tell (KHR_parallel_shader_compile). P: { state: 'none' }, where they
// are kept, by the names they have in `kinds` (name: fragment shader source), as { program, uniforms }.
function programsReady (P, vertexSource, kinds) {
    if (P.state === 'none') {
        const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
        const vertex = shader(gl.VERTEX_SHADER, vertexSource);
        for (const k in kinds) {
            const program = gl.createProgram();
            gl.attachShader(program, vertex);
            gl.attachShader(program, shader(gl.FRAGMENT_SHADER, kinds[k]));
            gl.linkProgram(program);
            P[k] = { program, uniforms: null };
        }
        P.state = 'asked';
    }
    if (P.state === 'asked') {
        const parallel = gl.getExtension('KHR_parallel_shader_compile'), all = Object.keys(kinds).map(k => P[k]);
        if (parallel && !all.every(p => gl.getProgramParameter(p.program, parallel.COMPLETION_STATUS_KHR))) return false;
        P.state = all.every(p => gl.getProgramParameter(p.program, gl.LINK_STATUS)) ? 'ready' : 'failed';
        if (P.state === 'ready') for (const p of all) p.uniforms = getUniforms(p.program);
    }
    return P.state === 'ready';
}

// The vertex shader of those that fill the picture from edge to edge.
const screenVertexSource = `
    precision highp float;
    attribute vec2 aPosition;
    varying vec2 vUv;
    void main () {
        vUv = aPosition * 0.5 + 0.5;
        gl_Position = vec4(aPosition, 0.0, 1.0);
    }
`;

// An off-screen target the size of the canvas: the one given, or a new one if it does not fit (any more).
// deep: half floats, for light brighter than the screen.
function canvasTarget (target, deep = false) {
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    if (target && target.width == width && target.height == height && target.deep === deep) return target;
    releaseTarget(target);
    target = deep ? createFBO(width, height, ext.formatRGBA.internalFormat, ext.formatRGBA.format, ext.halfFloatTexType, ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST)
                  : createFBO(width, height, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    target.deep = deep;
    return target;
}

function releaseTarget (target) {
    if (target) {
        gl.deleteTexture(target.texture);
        gl.deleteFramebuffer(target.fbo);
    }
    return null;
}

// How finely the most a mode asks of the graphics card is drawn (the liquid, the landscape). Where the frames come too slowly
// it is done at 0.7 of the size, and then at half of it; if that does not make them quicker, it was not the drawing, and it goes back.
function newPace () { return { scale: 1, time: 0, frames: 0, late: 0, before: 0, settled: false, sheet: null }; }
function paceWatch (P, dt) {
    if (P.settled) return;
    P.time += dt; P.frames++;
    if (dt > 1 / 50) P.late += dt;
    if (P.time < 2) return;
    const frame = P.time / P.frames, late = P.late > 0.6 * P.time;
    P.time = P.frames = P.late = 0;
    if (P.before && frame > 0.9 * P.before) { P.scale = Math.min(1, P.scale / 0.7); P.settled = true; }
    else if (!late) P.before = 0;
    else if (P.scale > 0.5) { P.before = frame; P.scale *= 0.7; }
    else P.settled = true;
}
// draw(target) onto `target`, at that size: if it is coarser, on a sheet of its own first, and from there onto the picture.
function drawAtPace (P, target, draw) {
    if (P.scale === 1) { draw(target); return; }
    const w = Math.round(P.scale * (target == null ? gl.drawingBufferWidth : target.width)), h = Math.round(P.scale * (target == null ? gl.drawingBufferHeight : target.height));
    if (!P.sheet || P.sheet.width !== w || P.sheet.height !== h) {
        releaseTarget(P.sheet);
        P.sheet = createFBO(w, h, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.sheet.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.clearColor(0, 0, 0, 1);
    draw(P.sheet);
    copyProgram.bind();
    gl.uniform1i(copyProgram.uniforms.uTexture, P.sheet.attach(0));
    blit(target);
}

// Whether the picture is ink on paper: a light one. (A GPU that cannot link the shaders shows the plain picture.)
function lightShows () {
    if (landShows()) return !SURFACES[config.MATERIAL];
    return config.MATERIAL === 'PAPER' && useVariant(sheetMaterial, []) && useVariant(finishMaterial, ['PAPER']);
}

// The sheet of paper for a picture of this size, drawn once; its finest grain is wide enough for 1600 pixels.
function paperSheet (width, height) {
    if (sheetTarget && sheetTarget.across === width && sheetTarget.up === height) return sheetTarget;
    const k = Math.min(1, 1600 / Math.max(width, height));
    releaseTarget(sheetTarget);
    sheetTarget = createFBO(Math.round(width * k), Math.round(height * k), gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    sheetTarget.across = width; sheetTarget.up = height;
    drawSheet(sheetTarget, width / height);
    return sheetTarget;
}
// A sheet that wide, or what of a longer one begins `from` there (in heights of it).
function drawSheet (target, wide, from = 0) {
    gl.disable(gl.BLEND);
    useVariant(sheetMaterial, []);
    sheetMaterial.bind();
    gl.uniform2f(sheetMaterial.uniforms.size, 720 * wide, 720);
    gl.uniform1f(sheetMaterial.uniforms.from, 720 * from);
    blit(target);
}

// What is written over the picture has to be dark on a light one (see body.on-paper in index.html).
function tendPage () {
    const light = washing && washing.front < washing.tabs ? washing.light : lightShows();
    if (light === pageLight) return;
    pageLight = light;
    document.body.classList.toggle('on-paper', light);
}

// The last step (see finishShaderSource): finishTarget onto `target`.
function drawFinish (target, paper, mirrors) {
    const width = target == null ? gl.drawingBufferWidth : target.width;
    const height = target == null ? gl.drawingBufferHeight : target.height;

    gl.disable(gl.BLEND);
    if (paper) paperSheet(width, height);

    const both = paper && mirrors && useVariant(finishMaterial, ['PAPER', 'MIRROR']);
    if (!both) finishMaterial.setKeywords([paper ? 'PAPER' : 'MIRROR']);
    finishMaterial.bind();
    const uniforms = finishMaterial.uniforms;
    gl.uniform1i(uniforms.uPicture, finishTarget.attach(0));
    if (mirrors) {
        // they look from the middle towards where the mode puts most of its picture (_look in PRESETS), or
        // else along the screen, and a little to this side and that
        const p = PRESETS[currentPresetName], [x, y] = p._look || (width > height ? [1, 0] : [0, 1]);
        gl.uniform1f(uniforms.aspectRatio, width / height);
        gl.uniform3f(uniforms.mirror, Math.PI / Math.max(2, Math.round(config.MIRRORS)), composition.turned,
                     Math.atan2(y, x * width / height) + MIRROR.DRIFT * Math.sin(2 * composition.turned));
    }
    if (paper) {
        gl.uniform1i(uniforms.uSheet, sheetTarget.attach(1));
        gl.uniform2f(uniforms.dot720, height / width / 720, 1 / 720);
        gl.uniform1f(uniforms.ink, PAPER.INK * config.BRIGHTNESS);
    }
    blit(target);
}

function drawSurface (target, surface) {
    let width = target == null ? gl.drawingBufferWidth : target.width;
    let height = target == null ? gl.drawingBufferHeight : target.height;

    // The normal comes from the 8 neighbours of each pixel. They sit ~0.4% of
    // the short side apart, but never closer than 1.25 dye texels (below that
    // the bilinear-filtered gradient turns into facets); relief is rescaled so
    // the look does not change with the dye resolution.
    const basePx = 0.0039 * Math.min(width, height);
    const tapPx = Math.max(basePx, 1.25 * width / dye.width);

    // with the pond showing, the liquid covers the screen and ripples the way the pond does (see WATER)
    let wet = waterShows();
    if (wet && !useVariant(surfaceMaterial, ['WATER'])) wet = false;
    if (!wet) surfaceMaterial.setKeywords([]);
    surfaceMaterial.bind();
    const uniforms = surfaceMaterial.uniforms;
    if (wet) waterUniforms(uniforms, 1);
    gl.uniform2f(uniforms.texelSize, tapPx / width, tapPx / height);
    gl.uniform1f(uniforms.aspectRatio, width / height);
    gl.uniform1f(uniforms.gain, dyeGain());
    gl.uniform1f(uniforms.relief, config.MATERIAL_RELIEF * basePx / tapPx);
    gl.uniform1f(uniforms.tint, config.MATERIAL_TINT);
    gl.uniform4f(uniforms.surface, surface.fresnel, surface.body, surface.film, surface.env);
    gl.uniform1i(uniforms.uTexture, dye.read.attach(0));
    blit(target);
}

// The variant of the filter shader. paper: for a picture on paper (the ribbed glass is glass either way).
function filterKeywords (filter, paper) {
    return paper && filter.keyword !== 'FLUTED' ? [filter.keyword, 'PAPER'] : [filter.keyword];
}

function drawFilter (filter, paper) {
    const pixelRatio = window.devicePixelRatio || 1;
    const cell = Math.max(1, Math.round((filter.size + filterState.scale * filter.step) * pixelRatio));
    const atlas = filter.keyword === 'ASCII' && getGlyphAtlas();        // (making it binds a texture, so before the others are bound)

    gl.disable(gl.BLEND);
    filterMaterial.setKeywords(filterKeywords(filter, paper));
    filterMaterial.bind();
    const uniforms = filterMaterial.uniforms;
    gl.uniform2f(uniforms.resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(uniforms.amount, filterState.intensity / 50);
    gl.uniform1f(uniforms.cell, cell);
    gl.uniform1i(uniforms.uScene, sceneTarget.attach(0));
    if (atlas) {
        gl.uniform1i(uniforms.uGlyphs, atlas.attach(1));
        gl.uniform1f(uniforms.glyphCount, atlas.count);
    }
    blit(null);
}

// The ASCII filter's glyph ramp, drawn once into a texture: one 20×40 cell per
// glyph in a single row (1900 px, inside the 2048 every GPU allows), white on
// black, sorted from the least ink to the most.
function getGlyphAtlas () {
    if (glyphAtlas) return glyphAtlas;

    const texture = gl.createTexture();
    const font = '700 32px ' + getComputedStyle(document.body).fontFamily;
    const paint = () => {
        const cellWidth = 20, cellHeight = 40;
        const sheet = document.createElement('canvas');
        sheet.width = cellWidth * ASCII_RAMP.length;
        sheet.height = cellHeight;
        const ctx = sheet.getContext('2d', { willReadFrequently: true });
        const draw = glyphs => {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, sheet.width, sheet.height);
            ctx.fillStyle = '#fff';
            ctx.font = font;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (let i = 0; i < glyphs.length; i++)
                ctx.fillText(glyphs[i], i * cellWidth + cellWidth / 2, cellHeight / 2 + 1);
        };
        // measure the ink of every glyph in this font, then draw them again from the lightest to the darkest
        draw(ASCII_RAMP);
        const px = ctx.getImageData(0, 0, sheet.width, sheet.height).data, ink = new Array(ASCII_RAMP.length).fill(0);
        for (let y = 0; y < cellHeight; y++)
            for (let x = 0; x < sheet.width; x++) ink[Math.floor(x / cellWidth)] += px[(y * sheet.width + x) * 4];
        draw([...ASCII_RAMP].map((g, i) => [g, ink[i]]).sort((a, b) => a[1] - b[1]).map(e => e[0]));

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    paint();
    // The UI webfont may still be loading — repaint with the real face once it arrives.
    if (document.fonts && document.fonts.load)
        document.fonts.load(font).then(paint, () => {});

    glyphAtlas = {
        texture,
        count: ASCII_RAMP.length,
        attach (id) {
            gl.activeTexture(gl.TEXTURE0 + id);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            return id;
        }
    };
    return glyphAtlas;
}

function drawColor (target, color) {
    colorProgram.bind();
    gl.uniform4f(colorProgram.uniforms.color, color.r, color.g, color.b, 1);
    blit(target);
}

function drawCheckerboard (target) {
    checkerboardProgram.bind();
    gl.uniform1f(checkerboardProgram.uniforms.aspectRatio, canvas.width / canvas.height);
    blit(target);
}

function drawDisplay (target, light) {
    let width = target == null ? gl.drawingBufferWidth : target.width;
    let height = target == null ? gl.drawingBufferHeight : target.height;

    // with the pond showing, the variant that draws its surface (see WATER)
    let wet = waterShows();
    if (wet && !useVariant(displayMaterial, displayKeywords(true, light))) wet = false;
    if (!wet) displayMaterial.setKeywords(displayKeywords(false, light));
    displayMaterial.bind();
    if (wet) waterUniforms(displayMaterial.uniforms, 4);
    if (config.SHADING)
        gl.uniform2f(displayMaterial.uniforms.texelSize, 1.0 / width, 1.0 / height);
    gl.uniform1i(displayMaterial.uniforms.uTexture, dye.read.attach(0));
    if (config.BLOOM && !light) {
        gl.uniform1i(displayMaterial.uniforms.uBloom, bloom.attach(1));
        gl.uniform1i(displayMaterial.uniforms.uDithering, ditheringTexture.attach(2));
        let scale = getTextureScale(ditheringTexture, width, height);
        gl.uniform2f(displayMaterial.uniforms.ditherScale, scale.x, scale.y);
    }
    if (config.SUNRAYS && !light)
        gl.uniform1i(displayMaterial.uniforms.uSunrays, sunrays.attach(3));
    gl.uniform1f(displayMaterial.uniforms.gain, dyeGain());
    gl.uniform2f(displayMaterial.uniforms.grade, config.BRIGHTNESS, config.HIGHLIGHTS);
    blit(target);
}

function applyBloom (source, destination) {
    if (bloomFramebuffers.length < 2)
        return;

    let last = destination;

    gl.disable(gl.BLEND);
    bloomPrefilterProgram.bind();
    const threshold = config.BLOOM_THRESHOLD / (config.BRIGHTNESS * dyeGain());     // the panel's is how bright on the screen, this is in the dye
    let knee = threshold * config.BLOOM_SOFT_KNEE + 0.0001;
    let curve0 = threshold - knee;
    let curve1 = knee * 2;
    let curve2 = 0.25 / knee;
    gl.uniform3f(bloomPrefilterProgram.uniforms.curve, curve0, curve1, curve2);
    gl.uniform1f(bloomPrefilterProgram.uniforms.threshold, threshold);
    gl.uniform1i(bloomPrefilterProgram.uniforms.uTexture, source.attach(0));
    blit(last);

    bloomBlurProgram.bind();
    for (let i = 0; i < bloomFramebuffers.length; i++) {
        let dest = bloomFramebuffers[i];
        gl.uniform2f(bloomBlurProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
        gl.uniform1i(bloomBlurProgram.uniforms.uTexture, last.attach(0));
        blit(dest);
        last = dest;
    }

    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.BLEND);

    for (let i = bloomFramebuffers.length - 2; i >= 0; i--) {
        let baseTex = bloomFramebuffers[i];
        gl.uniform2f(bloomBlurProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
        gl.uniform1i(bloomBlurProgram.uniforms.uTexture, last.attach(0));
        gl.viewport(0, 0, baseTex.width, baseTex.height);
        blit(baseTex);
        last = baseTex;
    }

    gl.disable(gl.BLEND);
    bloomFinalProgram.bind();
    gl.uniform2f(bloomFinalProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
    gl.uniform1i(bloomFinalProgram.uniforms.uTexture, last.attach(0));
    gl.uniform1f(bloomFinalProgram.uniforms.intensity, config.BLOOM_INTENSITY);
    blit(destination);
}

function applySunrays (source, mask, destination) {
    gl.disable(gl.BLEND);
    sunraysMaskProgram.bind();
    gl.uniform1i(sunraysMaskProgram.uniforms.uTexture, source.attach(0));
    blit(mask);

    sunraysProgram.bind();
    gl.uniform1f(sunraysProgram.uniforms.weight, config.SUNRAYS_WEIGHT);
    gl.uniform1i(sunraysProgram.uniforms.uTexture, mask.attach(0));
    blit(destination);
}

function blur (target, temp, iterations) {
    blurProgram.bind();
    for (let i = 0; i < iterations; i++) {
        gl.uniform2f(blurProgram.uniforms.texelSize, target.texelSizeX, 0.0);
        gl.uniform1i(blurProgram.uniforms.uTexture, target.attach(0));
        blit(temp);

        gl.uniform2f(blurProgram.uniforms.texelSize, 0.0, target.texelSizeY);
        gl.uniform1i(blurProgram.uniforms.uTexture, temp.attach(0));
        blit(target);
    }
}

function splatPointer (pointer) {
    let dx = pointer.deltaX * config.SPLAT_FORCE;
    let dy = pointer.deltaY * config.SPLAT_FORCE;
    splat(pointer.texcoordX, pointer.texcoordY, dx, dy, pointer.color);
}

function multipleSplats (amount) {
    for (let i = 0; i < amount; i++) {
        const color = generateColor(), level = 10.0 / config.BRIGHTNESS;
        color.r *= level;
        color.g *= level;
        color.b *= level;
        const x = Math.random();
        const y = Math.random();
        const dx = 1000 * (Math.random() - 0.5);
        const dy = 1000 * (Math.random() - 0.5);
        splat(x, y, dx, dy, color);
    }
}

// The shape the music has to fill: the screen's, or that of the part of it it draws into (see stageView).
function viewAspect () {
    const a = canvas.width / canvas.height;
    return stageView ? a * stageView.w / stageView.h : a;
}

function splat (x, y, dx, dy, color) {
    let radius = correctRadius(config.SPLAT_RADIUS / 100.0);
    const v = stageView;
    if (v) {
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        dx *= v.fx ? -v.s : v.s; dy *= v.fy ? -v.s : v.s; radius *= v.s * v.s;
    }
    splatProgram.bind();
    gl.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
    gl.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(splatProgram.uniforms.point, x, y);
    gl.uniform3f(splatProgram.uniforms.color, dx, dy, 0.0);
    gl.uniform1f(splatProgram.uniforms.radius, radius);
    blit(velocity.write);
    velocity.swap();

    gl.uniform1i(splatProgram.uniforms.uTarget, dye.read.attach(0));
    gl.uniform3f(splatProgram.uniforms.color, color.r, color.g, color.b);
    blit(dye.write);
    dye.swap();
}

function correctRadius (radius) {
    let aspectRatio = viewAspect();
    if (aspectRatio > 1)
        radius *= aspectRatio;
    return radius;
}

// The choreographed modes (see RIGS) are built from two things: pushes that move the fluid
// without colouring it, and stamps of dye that colour it without moving it.
function splatPush (x, y, dx, dy, radius) {
    radius = correctRadius(radius / 100.0);
    const v = stageView;
    if (v) {
        if (!(Math.abs(dx) + Math.abs(dy) >= 1e-3)) return;     // a part of the stage with no share of a hit: no push
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        dx *= v.fx ? -v.s : v.s; dy *= v.fy ? -v.s : v.s; radius *= v.s * v.s;
    }
    splatProgram.bind();
    gl.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
    gl.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(splatProgram.uniforms.point, x, y);
    gl.uniform3f(splatProgram.uniforms.color, dx, dy, 0.0);
    gl.uniform1f(splatProgram.uniforms.radius, radius);
    blit(velocity.write);
    velocity.swap();
}

// Stamps wait in a queue per kind and are drawn STAMP_BATCH to a blit (see stampSource); they
// only add, so the order they are drawn in does not matter. flushStamps() draws what is waiting.
const stampQueues = stampPrograms.map(() => ({ shape: new Float32Array(STAMP_BATCH * 4), tint: new Float32Array(STAMP_BATCH * 4), extra: new Float32Array(STAMP_BATCH * 4), n: 0 }));
// The part of the screen (x0, y0, x1, y1) the stamps drawn from now on may colour: all of it, unless a
// view keeps its shapes to itself (see playParts). Whoever changes it flushes before and after.
const STAMP_ANYWHERE = [-1, -1, 2, 2];
let stampClip = STAMP_ANYWHERE;

function stamp (kind, x, y, size, reach, color, a, e0, e1, e2, e3) {
    const q = stampQueues[kind], i = q.n * 4;
    q.shape[i] = x; q.shape[i + 1] = y; q.shape[i + 2] = size; q.shape[i + 3] = reach;
    q.tint[i] = color.r; q.tint[i + 1] = color.g; q.tint[i + 2] = color.b; q.tint[i + 3] = a;
    q.extra[i] = e0; q.extra[i + 1] = e1; q.extra[i + 2] = e2; q.extra[i + 3] = e3;
    if (++q.n === STAMP_BATCH) flushStamps(kind);
}

function flushStamps (kind) {
    if (kind === undefined) { stampQueues.forEach((q, k) => flushStamps(k)); return; }
    const q = stampQueues[kind], uniforms = stampPrograms[kind].uniforms;
    if (q.n === 0) return;
    stampPrograms[kind].bind();
    gl.uniform1i(uniforms.uTarget, dye.read.attach(0));
    gl.uniform1f(uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform1i(uniforms.count, q.n);
    gl.uniform4f(uniforms.clip, stampClip[0], stampClip[1], stampClip[2], stampClip[3]);
    gl.uniform4fv(uniforms['shape[0]'], q.shape);
    gl.uniform4fv(uniforms['tint[0]'], q.tint);
    if (uniforms['extra[0]']) gl.uniform4fv(uniforms['extra[0]'], q.extra);
    blit(dye.write);
    dye.swap();
    q.n = 0;
}

// A soft round spot of dye. radius: in SPLAT_RADIUS units, like a splat's.
function dotDye (x, y, color, radius) {
    let variance = correctRadius(radius / 100.0);
    const v = stageView;
    if (v && !(color.r + color.g + color.b >= 1e-5)) return;    // a part of the stage with no share of a hit: nothing to add
    if (v) { x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y); variance *= v.s * v.s; }
    stamp(STAMP_DOT, x, y, variance, 0, color, 0, 0, 0, 0, 0);
}

// A ripple: a ring of dye trailed by up to three more, `gap` apart, whose weights are `lobes`
// (trough, second crest, second trough). Drawn a little wider on every frame it really travels,
// which the fluid cannot do for it (it is incompressible, so a ring cannot push outward all
// round). A negative lobe is negative dye: it takes back what an earlier ring left there, so
// the ripple stays a thin moving line instead of filling in, and where two ripples cross they
// add and cancel like waves. ringRadius, gap: in screen heights. thickness: in SPLAT_RADIUS units.
function ringDye (x, y, ringRadius, color, thickness, gap, lobes) {
    let variance = correctRadius(thickness / 100.0);
    const v = stageView;
    if (v) {
        if (!(color.r + color.g + color.b >= 1e-5)) return;
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        ringRadius *= v.s; gap *= v.s; variance *= v.s * v.s;
    }
    stamp(STAMP_RING, x, y, ringRadius, 3.5 * Math.sqrt(variance), color, variance, gap, lobes[0], lobes[1], lobes[2]);
}
const RING_RIPPLE = [-0.92, 0, 0];

// A jellyfish. radius: of the bell, in screen heights. squeeze: 0 relaxed .. 1 contracted.
// (upX, upY): the unit vector it points along. sway: how far its tentacles hang to one side.
function bellDye (x, y, radius, squeeze, upX, upY, sway, color) {
    const v = stageView;
    if (v) {
        if (!(color.r + color.g + color.b >= 1e-5)) return;
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        radius *= v.s;
        if (v.fx) upX = -upX;
        if (v.fy) upY = -upY;
        if (v.fx !== v.fy) sway = -sway;         // a mirror image hangs its tentacles the other way
    }
    stamp(STAMP_BELL, x, y, radius, 0, color, squeeze, upX, upY, sway, 0);
}

// One raindrop ripple, rendered by the one-pass ring shader: a continuous
// gaussian annulus of dye centred on (x, y), with a matching radial outward
// push so the ring expands into a real concentric ripple over the following
// frames. Two fullscreen blits total (velocity + dye) — the previous JS-loop
// version needed up to 96. The shader aspect-corrects internally, so the
// ripple is a true circle on screen for any canvas shape. `thickness` is in
// config.SPLAT_RADIUS units and controls the width of the ring's cross-section.
function splatRing (x, y, ringRadius, ringForce, color, thickness = config.SPLAT_RADIUS) {
    thickness = correctRadius(thickness / 100.0);
    const v = stageView;
    if (v) {
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        ringRadius *= v.s; ringForce *= v.s; thickness *= v.s * v.s;
    }
    ringProgram.bind();
    gl.uniform1f(ringProgram.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(ringProgram.uniforms.point, x, y);
    gl.uniform1f(ringProgram.uniforms.radius, ringRadius);
    gl.uniform1f(ringProgram.uniforms.thickness, thickness);
    // Velocity pass — radial outward push along the annulus
    gl.uniform1i(ringProgram.uniforms.uTarget, velocity.read.attach(0));
    gl.uniform1f(ringProgram.uniforms.velocityPass, 1.0);
    gl.uniform1f(ringProgram.uniforms.force, ringForce);
    blit(velocity.write);
    velocity.swap();
    // Dye pass — tint the same annulus
    gl.uniform1i(ringProgram.uniforms.uTarget, dye.read.attach(0));
    gl.uniform1f(ringProgram.uniforms.velocityPass, 0.0);
    gl.uniform3f(ringProgram.uniforms.color, color.r, color.g, color.b);
    blit(dye.write);
    dye.swap();
}

// Emit a splat plus its N-fold rotated copies around the canvas center —
// the KALEIDO mode's mirror symmetry. Rotation happens in aspect-corrected
// space so the mandala stays rotationally symmetric on screen, not just in
// UV coordinates.
const KALEIDO_SYMMETRY = 6;
function emitKaleido (x, y, dx, dy, color) {
    const aspect = viewAspect();
    const px = (x - 0.5) * aspect, py = y - 0.5;
    const vx = dx * aspect,        vy = dy;
    for (let k = 0; k < KALEIDO_SYMMETRY; k++) {
        const a = (k / KALEIDO_SYMMETRY) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        splat(
            0.5 + (px * ca - py * sa) / aspect,
            0.5 + (px * sa + py * ca),
            (vx * ca - vy * sa) / aspect,
            vx * sa + vy * ca,
            color);
    }
}

// ============================================================
// Mouse/touch input is removed — flow is driven by audio below.
// `pause` keybinding kept for convenience.
// ============================================================
window.addEventListener('keydown', e => {
    if (e.code === 'KeyP') config.PAUSED = !config.PAUSED;
    if (e.code === 'KeyD') document.getElementById('debug').classList.toggle('visible');
});

function generateColor () {
    let c = HSVtoRGB(Math.random(), 1.0, 1.0);
    c.r *= 0.15;
    c.g *= 0.15;
    c.b *= 0.15;
    return c;
}

function HSVtoRGB (h, s, v) {
    let r, g, b, i, f, p, q, t;
    i = Math.floor(h * 6);
    f = h * 6 - i;
    p = v * (1 - s);
    q = v * (1 - f * s);
    t = v * (1 - (1 - f) * s);

    switch (i % 6) {
        case 0: r = v, g = t, b = p; break;
        case 1: r = q, g = v, b = p; break;
        case 2: r = p, g = v, b = t; break;
        case 3: r = p, g = q, b = v; break;
        case 4: r = t, g = p, b = v; break;
        case 5: r = v, g = p, b = q; break;
    }

    return {
        r,
        g,
        b
    };
}

function normalizeColor (input) {
    let output = {
        r: input.r / 255,
        g: input.g / 255,
        b: input.b / 255
    };
    return output;
}

function wrap (value, min, max) {
    let range = max - min;
    if (range == 0) return min;
    return (value - min) % range + min;
}

function getResolution (resolution) {
    let aspectRatio = gl.drawingBufferWidth / gl.drawingBufferHeight;
    if (aspectRatio < 1)
        aspectRatio = 1.0 / aspectRatio;

    let min = Math.round(resolution);
    let max = Math.round(resolution * aspectRatio);

    if (gl.drawingBufferWidth > gl.drawingBufferHeight)
        return { width: max, height: min };
    else
        return { width: min, height: max };
}

function getTextureScale (texture, width, height) {
    return {
        x: width / texture.width,
        y: height / texture.height
    };
}

function scaleByPixelRatio (input) {
    let pixelRatio = window.devicePixelRatio || 1;
    return Math.floor(input * pixelRatio);
}

function hashCode (s) {
    if (s.length == 0) return 0;
    let hash = 0;
    for (let i = 0; i < s.length; i++) {
        hash = (hash << 5) - hash + s.charCodeAt(i);
        hash |= 0; // Convert to 32bit integer
    }
    return hash;
};


// ============================================================
// AUDIO ENGINE
// Microphone → AnalyserNode → derives:
//   bands[6]  log-spaced frequency-band energies (0..1)
//   volume    time-domain RMS (0..1)
//   onset     spectral-flux based transient flag (per frame)
// ============================================================

const BAND_EDGES_HZ = [60, 200, 500, 1500, 3000, 6000, 12000];
const NUM_BANDS = BAND_EDGES_HZ.length - 1; // 6

// ============================================================
// RHYTHM — what the music is doing, not how loud it is.
//
// The six display bands above are levels on a dB scale, smoothed twice, and
// their 70 dB window clips loud bass: a kick drum moves the sub band from
// about 0.86 to 0.91. Anything driven by them flows like a tap, it does not
// dance. Rhythm listens to a second, unsmoothed analyser with headroom
// (see _initAnalyserOnce) and reports events instead:
//
//   low   35-110 Hz    kick drum, bass notes
//   mid   250-2500 Hz  snare, clap, chords, voice
//   high  5-14 kHz     hats, cymbals, air
// (and 110-230 Hz, heard only to catch a kick's punch a frame sooner)
//
// For each range, every frame:
//   struck   true on the frame a transient lands
//   hit      how much strength arrived this frame. A hit is called on the first
//            frame it shows, before its size is known, so the rest of it
//            arrives over the next frame or two; the parts add up to
//   strength the size of the current hit: 0.3 a ghost note, 1 a solid hit,
//            1.3 an accent
//   env      the last hit, decaying (instant attack, musical release)
//   level    0..1 sustained loudness, relative to the range's own recent peak
// and `snare` (with `snareEnv`): set once per mid hit that turns out to be
// broadband, i.e. a snare or a clap rather than a note; and `drop`: true on the
// kick that comes back after the kicks went missing for a beat or more (the
// first bar after a breakdown, a fill, a rest) — the moment to do something big.
//
// A transient is measured as spectral flux in linear amplitude: how much each
// bin rose over the last ~30 ms, summed over the range and divided by the
// range's recent peak. So 1 means "as much new sound as this range ever gets
// in this song" whether the source is a quiet microphone or a loud file, and
// a faint click in a silence stays faint. The threshold follows the range's
// own recent flux, so a busy passage does not fire on every wobble.
// ============================================================
const RHYTHM_RANGES = [
    // floor: least flux that counts; cool: share of the cooldown knob; release: env / level decay (s)
    { name: 'low',  lo: 35,   hi: 110,   floor: 0.22, cool: 0.30, release: 0.30 },
    { name: 'mid',  lo: 250,  hi: 2500,  floor: 0.16, cool: 0.26, release: 0.20 },
    { name: 'high', lo: 5000, hi: 14000, floor: 0.16, cool: 0.17, release: 0.10 },
    { name: 'bass', lo: 110,  hi: 230,   floor: 0.22, cool: 0.30, release: 0.30 },   // a kick's punch, a snare's body
];
const RHYTHM_MIN_DB = -120, RHYTHM_MAX_DB = -10;      // the rhythm analyser's window: room for a quiet microphone, headroom for a loud file
const RHYTHM_HISTORY = 8;                             // spectra kept, to measure a rise over ~30 ms at any frame rate
const RHYTHM_REACH = 0.016;                           // how far below the loudest range a range is still followed (36 dB)
const TONES = 12;                                     // pitch ranges heard one by one (R.tones): side by side from TONE_LO to TONE_HI,
const TONE_LO = 180, TONE_HI = 2000;                  // between three and four semitones each
const RHYTHM_AMP = new Float32Array(256);             // analyser byte -> linear amplitude
for (let i = 0; i < 256; i++) RHYTHM_AMP[i] = Math.pow(10, (RHYTHM_MIN_DB + i * (RHYTHM_MAX_DB - RHYTHM_MIN_DB) / 255) / 20);
const RHYTHM_SILENCE = RHYTHM_AMP[0];

class Rhythm {
    constructor (binHz, binCount) {
        this.ranges = RHYTHM_RANGES.map(r => ({
            ...r,
            k0: Math.max(1, Math.round(r.lo / binHz)),
            k1: Math.min(binCount - 1, Math.round(r.hi / binHz)),
        }));
        [this.low, this.mid, this.high, this.bass] = this.ranges;
        this.tones = Array.from({ length: TONES }, (_, i) => {
            const edge = j => Math.round(TONE_LO * Math.pow(TONE_HI / TONE_LO, j / TONES) / binHz);
            return { k0: edge(i), k1: Math.max(edge(i), edge(i + 1) - 1) };
        });
        this.history = [];
        for (let i = 0; i < RHYTHM_HISTORY; i++) this.history.push(new Uint8Array(binCount));
        this.reset();
    }

    reset () {
        for (const r of this.ranges) {
            r.amp = RHYTHM_SILENCE;     // mean amplitude of the range, this frame
            r.peak = RHYTHM_SILENCE;    // its recent peak — the range's own automatic gain
            r.flux = 0;                 // new sound this frame, relative to that peak
            r.mean = r.floor / 2.2;     // running flux, the adaptive part of the threshold
            r.last = -1e9;              // time of the last hit, ms
            r.struck = false; r.hit = 0; r.strength = 0; r.env = 0; r.level = 0;
        }
        for (const t of this.tones) { t.rise = 0; t.own = 0; t.mean = 0.05; t.last = -1e9; t.hit = 0; t.env = 0; }
        this.tonePeak = RHYTHM_SILENCE; // the loudest note lately
        for (const h of this.history) h.fill(0);
        this.head = 0;
        this.t = -1;                    // time of the last update, ms
        this.dt = 1 / 60;
        this.peak = RHYTHM_SILENCE;     // loudest range lately — the overall automatic gain
        this.loudness = 0;              // 0..1, how close the music is to its recent peak (0 in silence)
        this.snare = 0; this.snareEnv = 0;
        this.snareCalled = true;        // whether the current mid hit has already been judged a snare
        this.beat = 0;                  // count of low hits: lets a mode alternate left / right, big / small
        this.quiet = 1e9;               // seconds since the last low hit
        this.drop = false;
        this.kickGap = 0;               // seconds since the last solid kick (strength >= 0.85)
        this.kickEvery = 0.5;           // their usual spacing, seconds
        this.kickJitter = 1;            // how irregular that spacing is (0 = a metronome)
        this.solid = -1e9;              // the last low hit already counted as a solid kick
    }

    // bytes: the rhythm analyser's frequency data. now: ms. sensitivity, cooldownMs: the onset knobs.
    update (bytes, now, sensitivity, cooldownMs) {
        const dt = this.t < 0 ? 1 / 60 : Math.min(0.1, Math.max(1 / 240, (now - this.t) / 1000));
        this.t = now; this.dt = dt;
        const lag = Math.min(RHYTHM_HISTORY - 1, Math.max(1, Math.round(0.030 / dt)));
        const past = this.history[(this.head - lag + RHYTHM_HISTORY) % RHYTHM_HISTORY];
        const AMP = RHYTHM_AMP;

        let loudest = RHYTHM_SILENCE;
        for (const r of this.ranges) {
            let rise = 0, sum = 0;
            for (let k = r.k0; k <= r.k1; k++) {
                const a = AMP[bytes[k]], d = a - AMP[past[k]];
                if (d > 0) rise += d;
                sum += a;
            }
            const n = r.k1 - r.k0 + 1;
            r.amp = sum / n;
            r.rise = rise / n;
            if (r.amp > loudest) loudest = r.amp;
        }
        this.history[this.head].set(bytes);
        this.head = (this.head + 1) % RHYTHM_HISTORY;

        // Automatic gain: everything is judged against the recent peak, which lets go slowly (3 dB/s).
        // Below about -80 dB the "music" is mostly the room, so the picture dims instead of following it down.
        this.peak = Math.max(loudest, this.peak * Math.pow(10, -3 * dt / 20), RHYTHM_SILENCE);
        const presence = Math.min(1, Math.max(0, (20 * Math.log10(this.peak) + 98) / 18));
        this.loudness = presence * Math.min(1, Math.max(0, 1 + 20 * Math.log10(loudest / this.peak) / 24));
        this.quiet += dt;

        const factor = 1.15 + 0.85 * sensitivity, release = Math.pow(10, -4 * dt / 20);
        for (const r of this.ranges) {
            // a range may turn itself up by 36 dB at most: hats far below the bass still count, hiss does not
            r.peak = Math.max(r.amp, r.peak * release, this.peak * RHYTHM_REACH);
            r.flux = r.rise / r.peak;
            r.threshold = Math.max(r.floor, r.mean * factor);
            // the running flux ignores the height of the spikes, or a busy bar would deafen the next one
            r.mean += (Math.min(r.flux, r.threshold * 1.5) - r.mean) * (1 - Math.exp(-dt / 0.5));
            const level = Math.min(1, Math.max(0, 1 + Math.log10(r.amp / r.peak))) * presence;     // 20 dB below the peak = 0
            r.level = level > r.level ? level : r.level + (level - r.level) * (1 - Math.exp(-dt / r.release));
            r.env *= Math.exp(-dt / r.release);
            r.struck = false; r.hit = 0;
        }
        this.snareEnv *= Math.exp(-dt / 0.16);
        this.snare = 0;
        this.drop = false;
        this.kickGap += dt;

        const { low, mid, high, bass } = this;
        const ATTACK = 70;                       // ms during which a hit can still grow to its real size
        const size = flux => Math.min(1.3, Math.max(0.3, flux / 0.6)) * presence;
        const strike = (r, flux) => {
            if (flux <= 0 || presence <= 0) return;
            if (now - r.last > cooldownMs * r.cool) {
                r.last = now; r.struck = true; r.strength = r.hit = size(flux);
            } else if (now - r.last <= ATTACK && size(flux) > r.strength) {
                r.hit = size(flux) - r.strength; r.strength += r.hit;
            }
            if (r.strength > r.env && now - r.last <= ATTACK) r.env = r.strength;
        };

        // Kick: its body rises in `low`. Its punch often rises in `bass` a frame or two earlier — but so
        // does the body of a snare, which gives itself away by rising just as much in the mid range.
        const punch = bass.flux > bass.threshold && mid.flux < 0.6 * bass.flux ? bass.flux : 0;
        strike(low, Math.max(low.flux > low.threshold ? low.flux : 0, punch));
        if (low.struck) { this.beat++; this.quiet = 0; }
        // A solid kick, counted once it has shown its size. It is the drop if the kicks had gone
        // missing: for a steady four-on-the-floor one skipped beat is enough, for a syncopated
        // pattern (whose rests are part of the groove) it takes a real pause.
        if (low.strength >= 0.85 && this.solid !== low.last) {
            this.solid = low.last;
            const steady = this.kickJitter < 0.15;
            this.drop = this.kickGap >= (steady ? Math.max(0.6, 1.8 * this.kickEvery) : Math.max(1.0, 2.5 * this.kickEvery));
            if (this.kickGap < 2) {
                this.kickJitter += (Math.abs(this.kickGap - this.kickEvery) / this.kickEvery - this.kickJitter) * 0.25;
                this.kickEvery += (this.kickGap - this.kickEvery) * 0.25;
            }
            this.kickGap = 0;
        }

        // Mid: a note, a chord, a snare. Not the click on top of a kick, which is small next to its body.
        const own = mid.flux >= 0.5 * Math.max(low.flux, bass.flux * 0.8);
        strike(mid, mid.flux > mid.threshold && own ? mid.flux : 0);
        if (mid.struck) this.snareCalled = false;
        if (!this.snareCalled && now - mid.last <= ATTACK && mid.flux >= 0.45 && high.flux >= 0.3) {
            this.snareCalled = true;
            this.snare = Math.max(mid.strength, size(mid.flux));
            this.snareEnv = Math.max(this.snareEnv, this.snare);
        }

        strike(high, high.flux > high.threshold ? high.flux : 0);
        this.hearTones(bytes, past, presence, factor, release);
    }

    // The notes. R.tones, from low to high: `hit`, how strong the note is that begins in that pitch range
    // on this frame (0: none does), and `env`, the same dying away. A note is a line in the spectrum, so
    // what counts is the bin of the range that rose the most, and only what it rose more than the ranges
    // around do: a drum lifts them all alike. Of two neighbours the one that rose more has the note.
    hearTones (bytes, past, presence, factor, release) {
        const T = this.tones, AMP = RHYTHM_AMP;
        let loudest = RHYTHM_SILENCE;
        for (const t of T) {
            t.rise = 0;
            for (let k = t.k0; k <= t.k1; k++) {
                const a = AMP[bytes[k]];
                t.rise = Math.max(t.rise, a - AMP[past[k]]);
                loudest = Math.max(loudest, a);
            }
        }
        this.tonePeak = Math.max(loudest, this.tonePeak * release, this.peak * RHYTHM_REACH);
        const alike = T.map(t => t.rise).sort((a, b) => a - b)[TONES >> 1];
        let most = 0;
        for (const t of T) { t.own = Math.max(0, t.rise - 0.8 * alike) / this.tonePeak; most = Math.max(most, t.own); }
        T.forEach((t, i) => {
            const threshold = Math.max(0.12, t.mean * 0.8 * factor);
            t.mean += (Math.min(t.own, threshold * 1.5) - t.mean) * (1 - Math.exp(-this.dt / 0.5));
            t.env *= Math.exp(-this.dt / 0.2);
            t.hit = 0;
            const beside = Math.max(i > 0 ? T[i - 1].own : 0, i < TONES - 1 ? T[i + 1].own : 0);
            if (t.own < threshold || t.own < 0.45 * most || t.own < beside || this.t - t.last < 110) return;
            t.last = this.t;
            t.hit = Math.min(1, 0.25 + 1.5 * t.own) * presence;
            t.env = Math.max(t.env, t.hit);
        });
    }
}

// ============================================================
// STEREO — where the sound sits between the two channels, and how wide it is.
//
// Rhythm hears the two channels as one. A StereoImage listens to each on its
// own, and to the two as one, and says for the Rhythm of the same signal
//   where things sit: a number from -1 (in the left channel only) through 0
//   (as loud in both) to 1 (in the right channel only), and
//   how wide they are: 0 = one sound, the same in both channels (it is heard
//   as a point: in the middle, or wherever its levels put it) .. 1 = two
//   unrelated sounds that happen to be as loud (a wide pad, a room, a guitar
//   played twice — heard as coming from both sides at once),
// written into that Rhythm as
//   R.low.pan,  R.low.wide    the latest hit of the range (mid, high alike)
//   R.low.lean, R.low.spread  its sustained sound, the level
//   R.low.even                whether that is in both channels at the same
//                             moments (1) or in one at a time (0: two players
//                             taking turns, one on each side, lean to neither
//                             side over a second — but nothing is in the middle)
//   R.low.sure                whether the range has enough in it for its place
//                             to be told at all
//   R.pan,      R.wide        the sound as a whole
// It keeps the same for the six display bands (bandLean, bandSpread, bandEven)
// and for all the new sound of this frame (fluxPan, fluxWide).
//
// Where: from the level in each channel — a hit's from the new sound in each
// on the frame the hit is called (and again if it grows), a level's from each
// channel's amplitude, which is up at once and lets go slowly. How big a
// difference counts as "all the way to one side" is the panel's Surround
// contrast (stereoRange): music is rarely mixed hard left and right, so a few
// dB already move things clearly.
// How wide: one sound in both channels adds up when the channels are added
// (a + b); two unrelated ones only partly (about the root of a² + b²). The
// analysers give magnitudes only, so that is what is compared: how much is
// left of left + right when they are heard as one.
// Surround (see SURROUND) draws all this where it is.
// ============================================================
const STEREO_EPS = RHYTHM_SILENCE * 30;         // quieter than this is no sound: both channels alike
function stereoRange () { return 3 + 16 * (1 - AUDIO.SURROUND_CONTRAST); }      // dB between the channels that put a sound fully on one side
// where a sound sits, from its amplitude in each channel ...
function stereoPan (left, right) {
    return Math.max(-1, Math.min(1, 20 * Math.log10((right + STEREO_EPS) / (left + STEREO_EPS)) / stereoRange()));
}
// ... or from its power (the new sound of a hit is measured as power: see StereoImage.update)
function stereoPanPower (left, right) {
    return Math.max(-1, Math.min(1, 10 * Math.log10((right + STEREO_EPS * STEREO_EPS) / (left + STEREO_EPS * STEREO_EPS)) / stereoRange()));
}
// How wide: `one` is the amplitude of the two channels heard as one, `same` what it would be if they
// carried the same sound ((a + b) / 2), `apart` what it would be if they carried unrelated ones.
function stereoWidth (one, same, apart) {
    if (same < STEREO_EPS || same - apart < 0.03 * same) return 0;        // silence, or all on one side: nothing to be wide
    return Math.max(0, Math.min(1, (same - one) / (same - apart)));
}
// How evenly a sound is in both channels from moment to moment: 1 = as loud in both at every moment
// (in the middle, or wide), 0 = in one channel only at any one moment. same, apart: as above, each
// averaged over a moment — where only one channel sounds they are equal, where both do alike,
// `apart` is the smaller by a factor of the root of two.
function stereoEven (same, apart) {
    return same < STEREO_EPS ? 1 : Math.max(0, Math.min(1, (1 - apart / same) / (1 - Math.SQRT1_2)));
}

class StereoImage {
    // node: the signal, in two channels
    constructor (ctx, node) {
        this.node = node;
        this.splitter = ctx.createChannelSplitter(2);
        node.connect(this.splitter);
        const analyser = () => {
            const a = ctx.createAnalyser();
            a.fftSize = 2048;
            a.smoothingTimeConstant = 0;
            a.minDecibels = RHYTHM_MIN_DB;
            a.maxDecibels = RHYTHM_MAX_DB;
            return a;
        };
        // left, right, and the two as one (an analyser mixes its input down itself)
        this.analysers = [analyser(), analyser(), analyser()];
        this.splitter.connect(this.analysers[0], 0);
        this.splitter.connect(this.analysers[1], 1);
        node.connect(this.analysers[2]);
        const bins = this.analysers[0].frequencyBinCount, binHz = ctx.sampleRate / this.analysers[0].fftSize;
        this.ranges = RHYTHM_RANGES.map(r => ({ name: r.name, k0: Math.max(1, Math.round(r.lo / binHz)), k1: Math.min(bins - 1, Math.round(r.hi / binHz)) }));
        this.data = [0, 1, 2].map(() => new Uint8Array(bins));
        this.history = [0, 1, 2].map(() => Array.from({ length: RHYTHM_HISTORY }, () => new Uint8Array(bins)));
        const n = this.ranges.length, arrays = (count, size) => Array.from({ length: count }, () => new Float64Array(size));
        this.rise = arrays(3, n);               // new sound (power) in left, right, both as one, per range
        this.level = arrays(2, n);              // amplitude in left and right, per range: up at once, down slowly
        this.sums = arrays(3, n);               // running amplitude of: both as one, "the same sound", "unrelated sounds", per range
        this.bandLevel = arrays(2, NUM_BANDS);
        this.bandSums = arrays(3, NUM_BANDS);
        this.bandLean = new Array(NUM_BANDS).fill(0);
        this.bandSpread = new Array(NUM_BANDS).fill(0);
        this.bandEven = new Array(NUM_BANDS).fill(1);
        this.reset();
    }

    reset () {
        for (const h of this.history) for (const x of h) x.fill(0);
        for (const list of [this.rise, this.level, this.sums, this.bandLevel, this.bandSums]) for (const x of list) x.fill(0);
        this.head = 0;
        this.loud = [0, 0];
        this.best = { low: 0, mid: 0, high: 0 };        // the most new sound seen so far in each range's current hit
        this.bandLean.fill(0); this.bandSpread.fill(0); this.bandEven.fill(1);
        this.fluxPan = 0; this.fluxWide = 0;
    }

    disconnect () {
        try { this.node.disconnect(this.splitter); } catch (e) {}
        try { this.node.disconnect(this.analysers[2]); } catch (e) {}
        try { this.splitter.disconnect(); } catch (e) {}
    }

    // R: the Rhythm of the same signal, already updated for this frame. bands: the display bands' bins
    // ([{ lo, hi }]), when their place is wanted too.
    update (R, now, bands) {
        const dt = R.dt, lag = Math.min(RHYTHM_HISTORY - 1, Math.max(1, Math.round(0.030 / dt)));
        const keep = Math.exp(-dt / 0.12);           // a level is up at once and lets go slowly, in both channels alike
        const ease = 1 - Math.exp(-dt / 0.15);       // how wide a sustained sound is, is an average over a moment
        const AMP = RHYTHM_AMP, [dl, dr, dm] = this.data;
        const past = this.history.map(h => h[(this.head - lag + RHYTHM_HISTORY) % RHYTHM_HISTORY]), [pl, pr, pm] = past;
        for (let ch = 0; ch < 3; ch++) this.analysers[ch].getByteFrequencyData(this.data[ch]);
        // Sums over a stretch of bins. New sound is measured as power, not amplitude: what a hit adds to a
        // channel is then the same whether or not something else is still ringing there (powers of
        // unrelated sounds add, amplitudes do not), so a snare's tail on one side does not push the next
        // hat to the other.
        const m = this.measure || (this.measure = {});
        const span = (k0, k1) => {
            let l = 0, r = 0, one = 0, same = 0, apart = 0, upL = 0, upR = 0, upM = 0;
            for (let k = k0; k <= k1; k++) {
                const a = AMP[dl[k]], b = AMP[dr[k]], c = AMP[dm[k]];
                l += a; r += b; one += c; same += (a + b) / 2; apart += Math.sqrt(a * a + b * b) / 2;
                const a0 = AMP[pl[k]], b0 = AMP[pr[k]], c0 = AMP[pm[k]];
                if (a > a0) upL += a * a - a0 * a0;
                if (b > b0) upR += b * b - b0 * b0;
                if (c > c0) upM += c * c - c0 * c0;
            }
            const n = k1 - k0 + 1;
            m.l = l / n; m.r = r / n; m.one = one / n; m.same = same / n; m.apart = apart / n;
            m.upL = upL / n; m.upR = upR / n; m.upM = upM / n;
        };
        // how wide the new sound is: its power in each channel against its power in the two as one
        const widthOfNew = (upL, upR, upM) => {
            const a = Math.sqrt(upL), b = Math.sqrt(upR);
            return stereoWidth(Math.sqrt(upM), (a + b) / 2, Math.sqrt(upL + upR) / 2);
        };
        let loudL = 0, loudR = 0, allOne = 0, allSame = 0, allApart = 0, newL = 0, newR = 0, newM = 0;
        for (let i = 0; i < this.ranges.length; i++) {
            const r = this.ranges[i];
            span(r.k0, r.k1);
            this.rise[0][i] = m.upL; this.rise[1][i] = m.upR; this.rise[2][i] = m.upM;
            this.level[0][i] = Math.max(m.l, this.level[0][i] * keep);
            this.level[1][i] = Math.max(m.r, this.level[1][i] * keep);
            this.sums[0][i] += (m.one - this.sums[0][i]) * ease;
            this.sums[1][i] += (m.same - this.sums[1][i]) * ease;
            this.sums[2][i] += (m.apart - this.sums[2][i]) * ease;
            loudL = Math.max(loudL, m.l); loudR = Math.max(loudR, m.r);
            const n = r.k1 - r.k0 + 1;
            allOne += this.sums[0][i] * n; allSame += this.sums[1][i] * n; allApart += this.sums[2][i] * n;
            newL += m.upL * n; newR += m.upR * n; newM += m.upM * n;
        }
        this.loud[0] = Math.max(loudL, this.loud[0] * keep);
        this.loud[1] = Math.max(loudR, this.loud[1] * keep);
        if (bands) {
            for (let i = 0; i < bands.length; i++) {
                span(bands[i].lo, bands[i].hi - 1);
                this.bandLevel[0][i] = Math.max(m.l, this.bandLevel[0][i] * keep);
                this.bandLevel[1][i] = Math.max(m.r, this.bandLevel[1][i] * keep);
                this.bandSums[0][i] += (m.one - this.bandSums[0][i]) * ease;
                this.bandSums[1][i] += (m.same - this.bandSums[1][i]) * ease;
                this.bandSums[2][i] += (m.apart - this.bandSums[2][i]) * ease;
                if (Math.max(this.bandLevel[0][i], this.bandLevel[1][i]) > 0.03 * R.peak) this.bandLean[i] = stereoPan(this.bandLevel[0][i], this.bandLevel[1][i]);
                this.bandSpread[i] = stereoWidth(this.bandSums[0][i], this.bandSums[1][i], this.bandSums[2][i]);
                this.bandEven[i] = stereoEven(this.bandSums[1][i], this.bandSums[2][i]);
            }
        }
        for (let ch = 0; ch < 3; ch++) this.history[ch][this.head].set(this.data[ch]);
        this.head = (this.head + 1) % RHYTHM_HISTORY;

        const [A, B, M] = this.rise, BASS = 3;
        ['low', 'mid', 'high'].forEach((k, i) => {
            const r = R[k];
            // Where the sustained sound sits: read while there is some (within 20 dB of the range's recent
            // peak, which is as far down as Rhythm follows a level), kept after — as a sound dies away the
            // channel it is in sinks to the level of the one it is not in, and would read as the middle.
            const most = Math.max(this.level[0][i], this.level[1][i]);
            if (most > 0.1 * r.peak) r.lean = stereoPan(this.level[0][i], this.level[1][i]);
            else if (r.lean === undefined) r.lean = 0;
            // Can its place be told at all? Not that of a range with nothing of its own in it — what leaks into
            // it from the others, a hiss: that far down both channels read alike, whatever is played. (A
            // range with nothing in it has its peak held up at RHYTHM_REACH below the loudest one.)
            r.sure = r.peak > 1.25 * RHYTHM_REACH * R.peak && r.peak > 20 * STEREO_EPS;
            r.spread = stereoWidth(this.sums[0][i], this.sums[1][i], this.sums[2][i]);
            r.even = stereoEven(this.sums[1][i], this.sums[2][i]);
            // a kick's punch shows in the range above it first (see Rhythm), so a low hit is read from both
            const low = i === 0, a = A[i] + (low ? A[BASS] : 0), b = B[i] + (low ? B[BASS] : 0), one = M[i] + (low ? M[BASS] : 0);
            if (r.struck || (now - r.last <= 70 && a + b > this.best[k])) {
                this.best[k] = a + b;
                r.pan = stereoPanPower(a, b);
                r.wide = widthOfNew(a, b, one);
            } else if (r.pan === undefined) { r.pan = 0; r.wide = 0; }
        });
        // The sound as a whole: read while there is sound, kept through the silences between its hits (a
        // drum that has just been played on the left has not moved to the middle because it is quiet now).
        if (Math.max(this.loud[0], this.loud[1]) > 0.05 * Math.max(R.peak || 0, STEREO_EPS * 4)) {
            R.pan = stereoPan(this.loud[0], this.loud[1]);
            R.wide = stereoWidth(allOne, allSame, allApart);
        } else if (R.pan === undefined) { R.pan = 0; R.wide = 0; }
        this.fluxPan = stereoPanPower(newL, newR);
        this.fluxWide = widthOfNew(newL, newR, newM);
    }
}

// What each input was set to last time (its effect in Mix, the input of a multichannel device it
// listens to, how a MIDI instrument is read), by the device's name, so a rig set up once comes back.
const SOURCE_PREFS_KEY = 'swirl-sources-v1';
function sourcePrefs () {
    try { return JSON.parse(localStorage.getItem(SOURCE_PREFS_KEY)) || {}; } catch (e) { return {}; }
}
function saveSourcePref (key, patch) {
    try {
        const all = sourcePrefs();
        all[key] = Object.assign(all[key] || {}, patch);
        localStorage.setItem(SOURCE_PREFS_KEY, JSON.stringify(all));
    } catch (e) {}
}

class AudioAnalyzer {
    constructor () {
        this.ready = false;
        this.ctx = null;
        this.analyser = null;
        this.freqData = null;
        this.timeData = null;
        this.bands = new Array(NUM_BANDS).fill(0);
        this.smoothedBands = new Array(NUM_BANDS).fill(0);
        this.volume = 0;
        this.smoothedVolume = 0;
        this.onset = false;
        this.prevSpectrum = null;
        this.beatAnalyser = null;   // unsmoothed tap for the Rhythm analysis
        this.beatData = null;
        this.rhythm = null;         // Rhythm instance: hits, envelopes and levels per range
        this.fluxHistory = [];   // rolling window of recent flux values
        this.fluxHistoryMax = 43; // ~700ms at 60fps
        this.lastOnsetTime = 0;
        this.binToHz = 0;
        this.bandBinRanges = []; // [{lo, hi}] for each band

        // Multi-source mixer state. Each source feeds the analyser through its
        // own GainNode (a fader); all gains sum into mixBus -> analyser.
        // Sources also carry their own rhythm (`rhythm`: a Rhythm on their own signal, or a NoteRhythm for
        // MIDI), `effect` (what they play in Mix, 'AUTO' to leave it to Mix) and, for a multichannel
        // device, `channels` and the `channel` they listen to (0 = all of them).
        this.sources = [];               // [{ id, kind, label, node, gain, stream, mediaEl, muted, level, rhythm, effect, channels, channel }]
        this.midi = null;                // MIDIAccess, once asked for
        this.main = null;                // the rhythm the modes follow: `rhythm`, or it merged with MIDI instruments'
        this.merged = null;
        this.stereo = null;              // StereoImage of the mix: where its sound sits between the channels
        this.bandLean = new Array(NUM_BANDS).fill(0);    // ... each display band (-1 left .. 1 right)
        this.bandSpread = new Array(NUM_BANDS).fill(0);  // ... and how wide it is (0 one sound .. 1 unrelated in the two channels)
        this.bandEven = new Array(NUM_BANDS).fill(1);    // ... and whether it is in both channels at the same moments
        this.onsetPan = 0; this.onsetWide = 0;           // ... the latest onset
        this.pan = 0; this.wide = 0;                     // ... the sound as a whole
        this.mixBus = null;              // GainNode summing every source into the analyser
        this._nextSourceId = 1;
        this.currentDeviceId = null;     // last mic device added (for device-picker highlight)
        this.onSourcesChanged = null;    // UI callback: a source was added / removed / ended

        // iOS/Safari suspend the AudioContext on tab switch, screen lock or
        // an incoming call (state becomes 'suspended', or WebKit's private
        // 'interrupted') and don't reliably resume it — the page comes back
        // with a silent analyser. Nudge it awake whenever the page becomes
        // active again, and on the next touch as a belt-and-braces fallback.
        const tryResume = () => {
            if (this.ctx && this.ctx.state !== 'running') {
                this.ctx.resume().catch(() => {});
            }
        };
        document.addEventListener('visibilitychange', () => { if (!document.hidden) tryResume(); });
        window.addEventListener('pageshow', tryResume);
        window.addEventListener('focus', tryResume);
        document.addEventListener('touchend', tryResume, { passive: true });
    }

    async _ensureContext () {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') await this.ctx.resume();
    }

    _initAnalyserOnce () {
        if (this.analyser) return;
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = 0.7;
        // Mixer bus: every source's gain connects here; this feeds the analyser. Always in two channels
        // (a mono source sits in the middle), so the mix has a left and a right for Surround; the
        // analysers below still hear the two as one.
        this.mixBus = this.ctx.createGain();
        this.mixBus.channelCount = 2;
        this.mixBus.channelCountMode = 'explicit';
        this.mixBus.channelInterpretation = 'speakers';
        this.mixBus.connect(this.analyser);
        this.stereo = new StereoImage(this.ctx, this.mixBus);
        // Rhythm tap on the same bus: unsmoothed, with a window wide enough for a quiet
        // microphone and a loud file alike. See the Rhythm class.
        this.beatAnalyser = this.ctx.createAnalyser();
        this.beatAnalyser.fftSize = 2048;
        this.beatAnalyser.smoothingTimeConstant = 0;
        this.beatAnalyser.minDecibels = RHYTHM_MIN_DB;
        this.beatAnalyser.maxDecibels = RHYTHM_MAX_DB;
        this.mixBus.connect(this.beatAnalyser);
        this.beatData = new Uint8Array(this.beatAnalyser.frequencyBinCount);
        this.rhythm = new Rhythm(this.ctx.sampleRate / this.beatAnalyser.fftSize, this.beatAnalyser.frequencyBinCount);
        const binCount = this.analyser.frequencyBinCount;
        this.freqData = new Uint8Array(binCount);
        this.timeData = new Uint8Array(this.analyser.fftSize);
        this.prevSpectrum = new Float32Array(binCount);
        this.binToHz = this.ctx.sampleRate / this.analyser.fftSize;
        for (let i = 0; i < NUM_BANDS; i++) {
            const lo = Math.max(0, Math.floor(BAND_EDGES_HZ[i] / this.binToHz));
            const hi = Math.min(binCount - 1, Math.ceil(BAND_EDGES_HZ[i + 1] / this.binToHz));
            this.bandBinRanges.push({ lo, hi: Math.max(lo + 1, hi) });
        }
    }

    // Wire a new source into the mixer: node -> per-source gain -> (its pan, once it has one) -> out -> mixBus.
    _registerSource ({ kind, node, label, stream = null, mediaEl = null, toDestination = false, channels = 1 }) {
        const gain = this.ctx.createGain();
        node.connect(gain);
        // What goes on to the mix, always in two channels: a mono source sits in the middle.
        const out = this.ctx.createGain();
        out.channelCount = 2;
        out.channelCountMode = 'explicit';
        out.channelInterpretation = 'speakers';
        out.connect(this.mixBus);
        // Its own rhythm, after its fader: in Mix a source can drive an effect of its own (see mixPlan).
        const beat = this.ctx.createAnalyser();
        beat.fftSize = 2048;
        beat.smoothingTimeConstant = 0;
        beat.minDecibels = RHYTHM_MIN_DB;
        beat.maxDecibels = RHYTHM_MAX_DB;
        const src = {
            id: this._nextSourceId++,
            kind, node, gain, out, stream, mediaEl, label, toDestination,
            muted: false, level: 1,
            beat, beatData: new Uint8Array(beat.frequencyBinCount),
            rhythm: new Rhythm(this.ctx.sampleRate / beat.fftSize, beat.frequencyBinCount),
            channels, channel: 0, routing: [], effect: 'AUTO',
            pan: 0, panStage: null, image: null,
        };
        this._wireGain(src);
        // A second source on the same device takes its next input: one interface, several instruments.
        const lastInput = o => typeof o.channel === 'string' ? 2 * +o.channel.slice(1) : o.channel;
        const twins = this.sources.filter(o => o.label === label && o.channels > 1);
        const pref = sourcePrefs()[label] || {};
        const ch = twins.length ? Math.max(...twins.map(lastInput)) + 1 : (pref.channel || 0);
        this.sources.push(src);
        if (channels > 1 && ch !== 0) this.setSourceChannel(src.id, ch, false);
        src.effect = this._prefEffect(src);
        const pan = (sourcePrefs()[this._prefKey(src)] || {}).pan;
        if (pan) this.setSourcePan(src.id, pan, false);
        this.ready = true;
        if (this.onSourcesChanged) this.onSourcesChanged();
        return src;
    }

    // What a source's fader feeds: its own rhythm analyser, the speakers (a file only: routing a
    // microphone or a tab to the output would feed back or echo), and the mix — through its pan
    // if it has one.
    _wireGain (s) {
        try { s.gain.disconnect(); } catch (e) {}
        s.gain.connect(s.beat);
        if (s.toDestination) s.gain.connect(this.ctx.destination);
        s.gain.connect(s.panStage ? s.panStage.up : s.out);
    }

    // Where a source sits between left and right, -1 .. 1 (0: where it is by itself). Only Surround
    // shows it. A mono source is placed; a stereo one is balanced: the far channel is turned down.
    // Nothing of this is heard: a file plays to the speakers as it is.
    setSourcePan (id, pan, remember = true) {
        const s = this.sources.find(s => s.id === id);
        if (!s) return;
        pan = Math.max(-1, Math.min(1, +pan || 0));
        if (Math.abs(pan) < 0.05) pan = 0;
        s.pan = pan;
        if (s.kind === 'midi') {
            // an instrument without sound: its notes simply are where it is put
            for (const r of s.rhythm.ranges) { r.pan = pan; r.lean = pan; }
            s.rhythm.pan = pan;
        } else {
            if (!s.panStage && pan !== 0) {
                const up = this.ctx.createGain(), split = this.ctx.createChannelSplitter(2), merge = this.ctx.createChannelMerger(2);
                up.channelCount = 2; up.channelCountMode = 'explicit'; up.channelInterpretation = 'speakers';
                const gains = [this.ctx.createGain(), this.ctx.createGain()];
                up.connect(split);
                split.connect(gains[0], 0); split.connect(gains[1], 1);
                gains[0].connect(merge, 0, 0); gains[1].connect(merge, 0, 1);
                merge.connect(s.out);
                s.panStage = { up, split, merge, gains };
                this._wireGain(s);
            }
            this._applyPan(s);
        }
        if (remember) saveSourcePref(this._prefKey(s), { pan });
    }

    // The far channel is turned down by as much as reads as this pan (see stereoRange), all the way at the end.
    _applyPan (s) {
        if (!s.panStage) return;
        const far = Math.abs(s.pan) >= 1 ? 0 : Math.pow(10, -Math.abs(s.pan) * stereoRange() / 20);
        s.panStage.gains[0].gain.value = s.pan > 0 ? far : 1;
        s.panStage.gains[1].gain.value = s.pan < 0 ? far : 1;
    }

    // Surround contrast changed: the pans are set again so they still read as what they say.
    refreshPans () { for (const s of this.sources) this._applyPan(s); }

    // the name a source's choices are remembered under: its device, and the input it listens to
    _prefKey (s) { return s.label + (s.channel ? '#' + s.channel : ''); }
    _prefEffect (s) {
        const e = (sourcePrefs()[this._prefKey(s)] || {}).effect;
        return SHOW_RIGS.includes(e) ? e : 'AUTO';
    }

    // Which inputs of a multichannel device a source listens to: 0 = all of them, 1..n = one, 'p1',
    // 'p2'… = a stereo pair (inputs 1+2, 3+4…) — the way one audio interface carries a drum mic, a
    // guitar and a stereo piano. A device with two inputs is heard in stereo as it is; one with more
    // has no left and right of its own, so all of them are summed.
    setSourceChannel (id, ch, remember = true) {
        const s = this.sources.find(s => s.id === id);
        if (!s || !s.node) return;
        const pair = typeof ch === 'string' && ch[0] === 'p' ? +ch.slice(1) : 0;
        if (pair ? !(pair >= 1 && pair * 2 <= s.channels) : !(ch >= 0 && ch <= s.channels)) return;
        try { s.node.disconnect(); } catch (e) {}
        for (const n of s.routing) { try { n.disconnect(); } catch (e) {} }
        s.routing = [];
        if (ch === 0 && s.channels <= 2) s.node.connect(s.gain);
        else {
            const split = this.ctx.createChannelSplitter(s.channels);
            s.node.connect(split);
            s.routing.push(split);
            if (pair) {
                const merge = this.ctx.createChannelMerger(2);
                split.connect(merge, pair * 2 - 2, 0);
                split.connect(merge, pair * 2 - 1, 1);
                merge.connect(s.gain);
                s.routing.push(merge);
            } else if (ch === 0) {
                for (let i = 0; i < s.channels; i++) split.connect(s.gain, i);
            } else split.connect(s.gain, ch - 1);
        }
        s.channel = pair ? 'p' + pair : ch;
        s.rhythm.reset();
        if (remember) {
            saveSourcePref(s.label, { channel: ch });
            s.effect = this._prefEffect(s);
        }
    }

    // What a source plays in Mix: one of the modes, or 'AUTO'.
    setSourceEffect (id, effect) {
        const s = this.sources.find(s => s.id === id);
        if (!s) return;
        s.effect = SHOW_RIGS.includes(effect) ? effect : 'AUTO';
        saveSourcePref(this._prefKey(s), { effect: s.effect });
    }

    // How a MIDI instrument is read: 'auto' (channel 10 = drums), 'drums' or 'keys'.
    setSourceMapping (id, mode) {
        const s = this.sources.find(s => s.id === id);
        if (!s || s.kind !== 'midi') return;
        s.rhythm.mode = mode;
        saveSourcePref(s.label, { mapping: mode });
    }

    // The rhythm the modes follow: the mixed sound's, with every MIDI instrument's hits merged in.
    get mainRhythm () { return this.main || this.rhythm; }

    removeSource (id) {
        const i = this.sources.findIndex(s => s.id === id);
        if (i === -1) return;
        const s = this.sources[i];
        if (s.kind === 'midi') {
            for (const input of s.inputs) input.removeEventListener('midimessage', s.onMessage);
            if (this.midi) this.midi.removeEventListener('statechange', s.onState);
        }
        try { s.node && s.node.disconnect(); } catch (e) {}
        try { s.gain && s.gain.disconnect(); } catch (e) {}
        for (const n of s.routing || []) { try { n.disconnect(); } catch (e) {} }
        if (s.panStage) for (const n of [s.panStage.up, s.panStage.split, s.panStage.merge, ...s.panStage.gains]) { try { n.disconnect(); } catch (e) {} }
        if (s.image) s.image.disconnect();
        try { s.out && s.out.disconnect(); } catch (e) {}
        if (s.stream) s.stream.getTracks().forEach(t => t.stop());
        if (s.mediaEl) {
            s.mediaEl.pause();
            try { URL.revokeObjectURL(s.mediaEl.src); } catch (e) {}
        }
        this.sources.splice(i, 1);
        if (this.sources.length === 0) {
            this.ready = false;
            // Reset transient state so the next source doesn't inherit old flux
            this.fluxHistory.length = 0;
            if (this.prevSpectrum) this.prevSpectrum.fill(0);
            if (this.rhythm) this.rhythm.reset();
            this.main = null;
        }
        if (this.onSourcesChanged) this.onSourcesChanged();
    }

    // A MIDI source's fader scales how hard its notes land (its velocity); mute ignores them.
    setSourceLevel (id, level) {
        const s = this.sources.find(s => s.id === id);
        if (!s) return;
        s.level = level;
        if (!s.muted && s.gain) s.gain.gain.value = level;
    }

    setSourceMuted (id, muted) {
        const s = this.sources.find(s => s.id === id);
        if (!s) return;
        s.muted = muted;
        if (s.gain) s.gain.gain.value = muted ? 0 : s.level;
    }

    // A stream track ended on its own (mic unplugged, screen-share stopped).
    _onSourceTrackEnded (id) {
        this.removeSource(id);
    }

    // multichannel: ask for every input of the device (an audio interface), not the mono or stereo mix
    // a microphone gets; each instrument on it can then be a source of its own (setSourceChannel).
    async addMicrophone (deviceId, multichannel = false) {
        // Fail fast with a precise reason BEFORE touching getUserMedia, so the
        // UI can tell file:// apart from an in-app webview apart from a real
        // permission denial — instead of a generic "didn't start".
        if (!window.isSecureContext) {
            throw new Error('INSECURE_CONTEXT');      // file:// or plain http (not localhost)
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('NO_MEDIA_DEVICES');       // in-app webview / unsupported browser
        }
        const audioConstraints = {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
        };
        if (deviceId) audioConstraints.deviceId = { exact: deviceId };
        if (multichannel) audioConstraints.channelCount = { ideal: 8 };
        // getUserMedia FIRST, before any other await — Safari (iOS and macOS)
        // only shows the permission prompt inside a user activation, and
        // awaiting AudioContext setup first can drop out of it.
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        } catch (err) {
            // Safari can choke on the audio-processing constraints themselves
            // and report "no input found" even though a mic exists — retry
            // once with the plainest possible request before giving up.
            const n = err && err.name;
            if (n === 'OverconstrainedError' || n === 'NotFoundError' || n === 'TypeError') {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: deviceId ? { deviceId: { exact: deviceId } } : true,
                });
            } else {
                throw err;
            }
        }
        // Create the AudioContext AFTER the mic is live. WebKit locks the
        // context to the hardware sample rate at construction; on iOS the
        // audio route often switches when the mic activates (e.g. 48000 →
        // 44100), and a context built on the old rate reads pure silence
        // from createMediaStreamSource. If a context already exists at the
        // wrong rate and nothing else is using it, rebuild it.
        const track = stream.getAudioTracks()[0];
        const settings = track.getSettings ? track.getSettings() : {};
        if (this.ctx && this.sources.length === 0 &&
            settings.sampleRate && this.ctx.sampleRate !== settings.sampleRate) {
            try { this.ctx.close(); } catch (e) {}
            this.ctx = null;
            this.analyser = null;      // rebuild analysers + mix bus on the new context
            this.stereo = null;
            this.beatAnalyser = null;
            this.rhythm = null;
            this.mixBus = null;
            this.bandBinRanges = [];
        }
        await this._ensureContext();
        this._initAnalyserOnce();
        this.currentDeviceId = deviceId || settings.deviceId;
        const node = this.ctx.createMediaStreamSource(stream);
        // Pick a friendlier label from the device's actual name if available
        const label = track.label ? track.label.toUpperCase().slice(0, 24) : 'MIC';
        const channels = Math.max(1, Math.min(32, (track.getSettings && track.getSettings().channelCount) || 1));
        const src = this._registerSource({ kind: 'mic', node, label, stream, channels });
        stream.getAudioTracks().forEach(t => {
            t.onended = () => this._onSourceTrackEnded(src.id);
        });
        return src;
    }

    // Enumerate all audio input devices. Browsers hide device labels until
    // permission has been granted at least once, so we trigger a one-shot
    // getUserMedia() to unlock them, then immediately stop that stream.
    async listInputDevices () {
        let tempStream = null;
        try {
            // Only request a temp stream if we don't already have permission.
            // If labels are already populated, skip the prompt.
            let devices = await navigator.mediaDevices.enumerateDevices();
            const needPermission = devices
                .filter(d => d.kind === 'audioinput')
                .every(d => !d.label);
            if (needPermission) {
                tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                devices = await navigator.mediaDevices.enumerateDevices();
            }
            return devices.filter(d => d.kind === 'audioinput').map(d => ({
                deviceId: d.deviceId,
                label: d.label || 'Audio input',
                groupId: d.groupId,
            }));
        } finally {
            if (tempStream) tempStream.getTracks().forEach(t => t.stop());
        }
    }

    // MIDI inputs: electronic drum kits, digital pianos, keyboards. Asks for MIDI access the first time.
    async listMidiInputs () {
        if (!window.isSecureContext) throw new Error('INSECURE_CONTEXT');
        if (!navigator.requestMIDIAccess) throw new Error('NO_MIDI');
        if (!this.midi) this.midi = await navigator.requestMIDIAccess({ sysex: false });
        return [...this.midi.inputs.values()].filter(i => i.state !== 'disconnected')
            .map(i => ({ id: i.id, name: i.name || 'MIDI', manufacturer: i.manufacturer || '' }));
    }

    // A MIDI instrument as a source ('ALL': every MIDI input at once). It makes no sound here — the
    // instrument plays through its own speakers — but its notes drive the picture: see NoteRhythm.
    async addMidi (inputId) {
        await this.listMidiInputs();
        const inputs = [...this.midi.inputs.values()].filter(i => i.state !== 'disconnected' && (inputId === 'ALL' || i.id === inputId));
        if (!inputs.length) throw new Error('NO_MIDI_INPUT');
        await this._ensureContext();
        this._initAnalyserOnce();
        const label = inputId === 'ALL' ? 'MIDI · ALL' : 'MIDI · ' + (inputs[0].name || 'MIDI').toUpperCase().slice(0, 18);
        const rhythm = new NoteRhythm();
        const pref = sourcePrefs()[label] || {};
        if (pref.mapping === 'drums' || pref.mapping === 'keys') rhythm.mode = pref.mapping;
        const src = { id: this._nextSourceId++, kind: 'midi', label, inputs, rhythm, muted: false, level: 1, channels: 1, channel: 0, effect: 'AUTO', pan: 0 };
        src.effect = this._prefEffect(src);
        this.sources.push(src);
        this.setSourcePan(src.id, (sourcePrefs()[this._prefKey(src)] || {}).pan || 0, false);
        src.onMessage = e => { if (!src.muted) rhythm.message(e.data, src.level); };
        for (const input of inputs) {
            input.addEventListener('midimessage', src.onMessage);
            if (input.open) input.open().catch(() => {});
        }
        // the instrument unplugged: its source goes, like a microphone's
        src.onState = e => {
            if (e.port && inputs.includes(e.port) && inputs.every(i => i.state === 'disconnected')) this.removeSource(src.id);
        };
        this.midi.addEventListener('statechange', src.onState);
        this.ready = true;
        if (this.onSourcesChanged) this.onSourcesChanged();
        return src;
    }

    async addDisplay () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
            throw new Error('UNSUPPORTED');
        }
        // Picker first (user-gesture safety, same as addMicrophone), and
        // shape it toward choices that actually carry audio: hide this page's
        // own tab, and on macOS hide "Entire screen" — no browser can capture
        // whole-screen audio on a Mac, only TAB shares have audio there.
        // Unknown dictionary members are ignored by other browsers.
        const displayOpts = {
            video: true,            // required by spec even though we only want audio
            audio: true,
            selfBrowserSurface: 'exclude',
        };
        if (isMacPlatform()) displayOpts.monitorTypeSurfaces = 'exclude';
        const stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
        await this._ensureContext();
        this._initAnalyserOnce();
        // Drop video tracks immediately to save GPU/network
        stream.getVideoTracks().forEach(t => t.stop());
        if (stream.getAudioTracks().length === 0) {
            stream.getTracks().forEach(t => t.stop());
            throw new Error('NO_AUDIO_TRACK');
        }
        const node = this.ctx.createMediaStreamSource(stream);
        const src = this._registerSource({ kind: 'display', node, label: 'SYSTEM', stream });
        stream.getAudioTracks().forEach(t => {
            t.onended = () => this._onSourceTrackEnded(src.id);
        });
        return src;
    }

    async addFile (file) {
        await this._ensureContext();
        this._initAnalyserOnce();
        const url = URL.createObjectURL(file);
        const audioEl = new Audio();
        audioEl.src = url;
        audioEl.loop = true;
        audioEl.crossOrigin = 'anonymous';
        const node = this.ctx.createMediaElementSource(audioEl);
        await audioEl.play();
        // toDestination: file audio is also sent to the speakers (mic/system aren't)
        const src = this._registerSource({
            kind: 'file', node, label: 'FILE: ' + (file.name || 'audio'),
            mediaEl: audioEl, toDestination: true,
        });
        return src;
    }

    tick () {
        if (!this.ready) return;
        this.analyser.getByteFrequencyData(this.freqData);
        this.analyser.getByteTimeDomainData(this.timeData);

        // Per-band mean energy, normalized to 0..1
        for (let i = 0; i < NUM_BANDS; i++) {
            const { lo, hi } = this.bandBinRanges[i];
            let sum = 0;
            for (let k = lo; k < hi; k++) sum += this.freqData[k];
            const mean = sum / (hi - lo) / 255;
            this.bands[i] = mean;
            // Slight smoothing to avoid stuttering splats
            this.smoothedBands[i] = this.smoothedBands[i] * 0.6 + mean * 0.4;
        }

        // RMS volume from time-domain (centred at 128)
        let sqSum = 0;
        for (let k = 0; k < this.timeData.length; k++) {
            const v = (this.timeData[k] - 128) / 128;
            sqSum += v * v;
        }
        this.volume = Math.sqrt(sqSum / this.timeData.length);
        this.smoothedVolume = this.smoothedVolume * 0.85 + this.volume * 0.15;

        // Spectral flux for onset detection
        let flux = 0;
        for (let k = 0; k < this.freqData.length; k++) {
            const cur = this.freqData[k] / 255;
            const d = cur - this.prevSpectrum[k];
            if (d > 0) flux += d;
            this.prevSpectrum[k] = cur;
        }
        // Normalize roughly
        flux /= this.freqData.length;

        // Maintain rolling history and compute mean baseline
        this.fluxHistory.push(flux);
        if (this.fluxHistory.length > this.fluxHistoryMax) this.fluxHistory.shift();
        let mean = 0;
        for (let i = 0; i < this.fluxHistory.length; i++) mean += this.fluxHistory[i];
        mean /= Math.max(1, this.fluxHistory.length);

        const now = performance.now();
        const threshold = mean * AUDIO.ONSET_SENSITIVITY + 0.0005; // adaptive + floor
        this.onset = false;
        if (flux > threshold && (now - this.lastOnsetTime) > AUDIO.ONSET_COOLDOWN_MS && this.volume > 0.02) {
            this.onset = true;
            this.lastOnsetTime = now;
        }

        if (this.rhythm) {
            this.beatAnalyser.getByteFrequencyData(this.beatData);
            this.rhythm.update(this.beatData, now, AUDIO.ONSET_SENSITIVITY, AUDIO.ONSET_COOLDOWN_MS);
        }

        // Surround: where the mix sits between its two channels (see StereoImage)
        const surround = AUDIO.SURROUND && !!this.stereo;
        if (surround) {
            this.stereo.update(this.rhythm, now, this.bandBinRanges);
            for (let i = 0; i < NUM_BANDS; i++) { this.bandLean[i] = this.stereo.bandLean[i]; this.bandSpread[i] = this.stereo.bandSpread[i]; this.bandEven[i] = this.stereo.bandEven[i]; }
            if (this.onset) { this.onsetPan = this.stereo.fluxPan; this.onsetWide = this.stereo.fluxWide; }
            this.pan = this.rhythm.pan; this.wide = this.rhythm.wide;
        }

        // Each source's own rhythm (Mix can give each its own effect), and MIDI instruments, which the
        // analysers cannot hear: their notes go into the bands, the volume and the onset, and their hits
        // into the rhythm the modes follow.
        let midi = null;
        for (const s of this.sources) {
            if (s.kind === 'midi') {
                s.rhythm.update(now, AUDIO.ONSET_COOLDOWN_MS);
                (midi || (midi = [])).push(s.rhythm);
            } else if (s.beat) {
                s.beat.getByteFrequencyData(s.beatData);
                s.rhythm.update(s.beatData, now, AUDIO.ONSET_SENSITIVITY, AUDIO.ONSET_COOLDOWN_MS);
                if (surround) {
                    if (!s.image) s.image = new StereoImage(this.ctx, s.out);
                    s.image.update(s.rhythm, now, null);
                }
            }
        }
        if (midi) {
            for (const N of midi) {
                for (let i = 0; i < NUM_BANDS; i++) {
                    if (N.bands[i] > this.bands[i]) { this.bandLean[i] = N.pan || 0; this.bandSpread[i] = 0; this.bandEven[i] = 1; }
                    this.bands[i] = Math.max(this.bands[i], N.bands[i]);
                    this.smoothedBands[i] = Math.max(this.smoothedBands[i], N.bands[i]);
                }
                if (N.volume > this.volume) { this.pan = N.pan || 0; this.wide = 0; }
                this.volume = Math.max(this.volume, N.volume);
                this.smoothedVolume = Math.max(this.smoothedVolume, N.volume);
                if (N.onset && now - this.lastOnsetTime > AUDIO.ONSET_COOLDOWN_MS) { this.onset = true; this.lastOnsetTime = now; this.onsetPan = N.pan || 0; this.onsetWide = 0; }
            }
            const heard = this.sources.some(s => s.kind !== 'midi') ? [this.rhythm, ...midi] : midi;
            this.main = mergeRhythms(this.merged || (this.merged = {}), heard);
        } else this.main = this.rhythm;
    }
}

// ============================================================
// NOTES — a MIDI instrument, heard the way Rhythm hears sound.
//
// An electronic drum kit, a digital piano or a keyboard says exactly which
// note it played and how hard, with no microphone in between. NoteRhythm turns
// those notes into the events Rhythm reports — low / mid / high hits, snare,
// drop, envelopes and levels — so every mode plays a MIDI instrument the way it
// plays sound, only on the dot:
//   drums (MIDI channel 10, or a source set to drums): kick -> low; snare, side
//   stick, clap -> mid + snare; toms -> mid; hi-hats, cymbals, percussion -> high
//   anything else, by pitch: below C3 -> low (bass notes), C3-B4 -> mid,
//   C5 and up -> high
// Velocity is the strength of a hit (127 = an accent). Held notes and the
// sustain pedal keep a range's level up. It also reports the six display bands,
// a volume and an onset, so the modes that follow those (Anchors, Lissajous…)
// move with it too.
// ============================================================
const DRUM_NOTES = {};
for (const n of [35, 36]) DRUM_NOTES[n] = 'kick';
for (const n of [37, 38, 39, 40]) DRUM_NOTES[n] = 'snare';
for (const n of [41, 43, 45, 47, 48, 50]) DRUM_NOTES[n] = 'tom';
for (const n of [22, 26, 42, 44, 46]) DRUM_NOTES[n] = 'hat';          // 22, 26: the hi-hat edge on Roland kits
for (const n of [49, 51, 52, 53, 55, 57, 59]) DRUM_NOTES[n] = 'cymbal';
const DRUM_BAND = { kick: 0, tom: 1, snare: 2, hat: 5, cymbal: 4 };

class NoteRhythm {
    constructor () {
        this.ranges = RHYTHM_RANGES.map(r => ({ name: r.name, cool: r.cool, release: r.release }));
        [this.low, this.mid, this.high, this.bass] = this.ranges;
        this.tones = Array.from({ length: TONES }, () => ({ hit: 0, env: 0 }));
        this.mode = 'auto';             // 'auto' (channel 10 = drums), 'drums' or 'keys'
        this.bands = new Array(NUM_BANDS).fill(0);
        this.reset();
    }

    reset () {
        for (const r of this.ranges) {
            r.last = -1e9; r.struck = false; r.hit = 0; r.strength = 0; r.env = 0; r.level = 0;
            r.held = new Map();         // note -> velocity of the notes held down in this range
        }
        for (const t of this.tones) { t.hit = 0; t.env = 0; }
        this.queue = [];
        this.pedal = false; this.sustained = new Set();
        this.t = -1; this.dt = 1 / 60;
        this.loudness = 0;
        this.snare = 0; this.snareEnv = 0;
        this.beat = 0; this.quiet = 1e9; this.drop = false;
        this.kickGap = 0; this.kickEvery = 0.5; this.kickJitter = 1; this.solid = -1e9;
        this.bands.fill(0); this.volume = 0; this.onset = false;
        this.drumsSeen = false;         // whether this instrument has played a drum note yet
    }

    // a raw MIDI message from the instrument. scale: the source's fader (1 = as played)
    message (data, scale = 1) {
        if (!data || data.length < 2) return;
        const type = data[0] & 0xF0, ch = data[0] & 0x0F, note = data[1], vel = data.length > 2 ? data[2] : 0;
        if (type === 0x90 && vel > 0) {
            const drums = this.mode === 'drums' || (this.mode === 'auto' && ch === 9);
            this.queue.push({ note, v: Math.min(127, vel * scale) / 127, drums });
        } else if (type === 0x80 || (type === 0x90 && vel === 0)) {
            for (const r of this.ranges) if (r.held.has(note)) {
                if (this.pedal) this.sustained.add(note); else r.held.delete(note);
            }
        } else if (type === 0xB0 && note === 64) {             // sustain pedal
            this.pedal = vel >= 64;
            if (!this.pedal) {
                for (const n of this.sustained) for (const r of this.ranges) r.held.delete(n);
                this.sustained.clear();
            }
        } else if (type === 0xB0 && (note === 120 || note === 123)) {   // all sound / all notes off
            for (const r of this.ranges) r.held.clear();
            this.sustained.clear();
        }
    }

    // now: ms. cooldownMs: the onset knob, shared with Rhythm so both hear the same density of hits.
    update (now, cooldownMs) {
        const dt = this.t < 0 ? 1 / 60 : Math.min(0.1, Math.max(1 / 240, (now - this.t) / 1000));
        this.t = now; this.dt = dt;
        for (const r of this.ranges) { r.struck = false; r.hit = 0; r.env *= Math.exp(-dt / r.release); }
        for (const t of this.tones) { t.hit = 0; t.env *= Math.exp(-dt / 0.2); }
        this.snareEnv *= Math.exp(-dt / 0.16);
        this.snare = 0; this.drop = false; this.onset = false;
        this.kickGap += dt; this.quiet += dt;
        for (let i = 0; i < NUM_BANDS; i++) this.bands[i] *= Math.exp(-dt / 0.25);

        const ATTACK = 70;
        const strike = (r, size) => {
            if (now - r.last > cooldownMs * r.cool) { r.last = now; r.struck = true; r.strength = r.hit = size; }
            else if (now - r.last <= ATTACK && size > r.strength) { r.hit = size - r.strength; r.strength = size; }
            if (r.strength > r.env && now - r.last <= ATTACK) r.env = r.strength;
        };
        let loudest = 0;
        for (const { note, v, drums } of this.queue) {
            const size = 0.3 + v;                               // 0.3 a ghost note .. 1.3 an accent
            let r, band;
            if (drums) {
                this.drumsSeen = true;
                const kind = DRUM_NOTES[note] || (note < 35 ? 'kick' : 'hat');
                r = kind === 'kick' ? this.low : kind === 'snare' || kind === 'tom' ? this.mid : this.high;
                strike(r, size);
                if (kind === 'snare') { this.snare = Math.max(this.snare, size); this.snareEnv = Math.max(this.snareEnv, size); }
                band = DRUM_BAND[kind];
            } else {
                r = note < 48 ? this.low : note < 72 ? this.mid : this.high;
                strike(r, size);
                r.held.set(note, v);
                const place = TONES * Math.log(440 * Math.pow(2, (note - 69) / 12) / TONE_LO) / Math.log(TONE_HI / TONE_LO);
                const tone = this.tones[Math.max(0, Math.min(TONES - 1, Math.floor(place)))];
                tone.hit = Math.max(tone.hit, Math.min(1, size)); tone.env = Math.max(tone.env, tone.hit);
                band = Math.max(0, Math.min(NUM_BANDS - 1, Math.floor((note - 24) / 12)));
            }
            if (r === this.low && r.struck) { this.beat++; this.quiet = 0; }
            this.bands[band] = Math.max(this.bands[band], 0.35 + 0.65 * v);
            loudest = Math.max(loudest, v);
            this.onset = true;
        }
        this.queue.length = 0;

        // a solid kick, and the drop: as in Rhythm
        const low = this.low;
        if (low.strength >= 0.85 && this.solid !== low.last) {
            this.solid = low.last;
            const steady = this.kickJitter < 0.15;
            this.drop = this.kickGap >= (steady ? Math.max(0.6, 1.8 * this.kickEvery) : Math.max(1.0, 2.5 * this.kickEvery));
            if (this.kickGap < 2) {
                this.kickJitter += (Math.abs(this.kickGap - this.kickEvery) / this.kickEvery - this.kickJitter) * 0.25;
                this.kickEvery += (this.kickGap - this.kickEvery) * 0.25;
            }
            this.kickGap = 0;
        }
        // levels: held notes keep a range up, a hit lifts it for its release
        for (const r of this.ranges) {
            let held = 0;
            for (const v of r.held.values()) held = Math.max(held, v);
            const target = Math.max(held ? 0.55 + 0.45 * held : 0, Math.min(1, r.env));
            r.level = target > r.level ? target : r.level + (target - r.level) * (1 - Math.exp(-dt / r.release));
            if (held) {
                for (const [n, v] of r.held) {
                    const b = Math.max(0, Math.min(NUM_BANDS - 1, Math.floor((n - 24) / 12)));
                    this.bands[b] = Math.max(this.bands[b], 0.3 + 0.4 * v);
                }
            }
        }
        // loudness: up while it plays, easing off over a couple of seconds after the last note
        const playing = Math.max(this.low.level, this.mid.level, this.high.level);
        const target = loudest ? 0.55 + 0.45 * loudest : 0;
        this.loudness = Math.max(target, playing * 0.9, this.loudness * Math.exp(-dt / 1.5));
        this.volume = 0.3 * Math.max(...this.bands);
    }
}

// The rhythm the modes follow when MIDI instruments play: the mixed sound's and every instrument's
// hits as one. Written into `out`, a plain object reused every frame.
function mergeRhythms (out, list) {
    for (const k of ['low', 'mid', 'high', 'bass']) {
        const o = out[k] || (out[k] = { name: k });
        let struck = false, hit = 0, env = 0, level = 0, last = -1e9, strength = 0, struckStrength = 0;
        let pan = 0, wide = 0, lean = 0, spread = 0, even = 1, sure = true;      // where it sits between left and right and how wide it is: its latest hit, its loudest sustained sound
        for (const R of list) {
            const r = R[k];
            if (r.struck) { struck = true; struckStrength = Math.max(struckStrength, r.strength); }
            hit += r.hit; env = Math.max(env, r.env);
            if (r.level > level) { level = r.level; lean = r.lean || 0; spread = r.spread || 0; even = r.even === undefined ? 1 : r.even; sure = r.sure !== false; }
            if (r.last > last) { last = r.last; strength = r.strength; pan = r.pan || 0; wide = r.wide || 0; }
        }
        o.struck = struck; o.hit = hit; o.env = env; o.level = level; o.last = last;
        o.strength = struck ? struckStrength : strength;
        o.pan = pan; o.wide = wide; o.lean = lean; o.spread = spread; o.even = even; o.sure = sure;
    }
    const tones = out.tones || (out.tones = Array.from({ length: TONES }, () => ({ hit: 0, env: 0 })));
    tones.forEach((o, i) => {
        o.hit = 0; o.env = 0;
        for (const R of list) { o.hit = Math.max(o.hit, R.tones[i].hit); o.env = Math.max(o.env, R.tones[i].env); }
    });
    let lead = list[0];
    for (const R of list) if (R.low.last > lead.low.last) lead = R;
    out.snare = Math.max(...list.map(R => R.snare));
    out.snareEnv = Math.max(...list.map(R => R.snareEnv));
    out.drop = list.some(R => R.drop);
    out.quiet = Math.min(...list.map(R => R.quiet));
    out.loudness = Math.max(...list.map(R => R.loudness));
    const loudest = list.reduce((best, R) => R.loudness > best.loudness ? R : best, list[0]);
    out.pan = loudest.pan || 0; out.wide = loudest.wide || 0;
    out.dt = list[0].dt;
    out.beat = list.reduce((n, R) => n + R.beat, 0);
    out.kickEvery = lead.kickEvery; out.kickJitter = lead.kickJitter;
    return out;
}

// ============================================================
// AUDIO → FLUID
// Maps each frequency band to a fixed anchor on the canvas.
// Each anchor wobbles slowly so colors are not pinned in a line.
// Onsets fire `multipleSplats` for extra punch.
// ============================================================

const BAND_ANCHORS = [
    { baseX: 0.18, baseY: 0.55, hue: 0.00 }, // sub-bass — red
    { baseX: 0.32, baseY: 0.45, hue: 0.08 }, // bass     — orange
    { baseX: 0.46, baseY: 0.58, hue: 0.55 }, // low-mid  — cyan
    { baseX: 0.60, baseY: 0.42, hue: 0.66 }, // mid      — blue
    { baseX: 0.74, baseY: 0.55, hue: 0.78 }, // high-mid — violet
    { baseX: 0.88, baseY: 0.45, hue: 0.92 }, // air      — magenta
];

// All audio-mapping knobs live here so the settings panel can mutate them.
const AUDIO = {
    BAND_THRESHOLD: 0.08,     // ignore band energies under this (floor noise)
    SPLAT_FORCE: 1500,        // per-band push magnitude
    VOLUME_GAIN: 1.2,         // how much overall volume amplifies the force
    COLOR_GAIN: 0.41,         // upper-asymptote of per-splat dye brightness
    COLOR_KNEE: 1.6,          // soft-clip knee — larger = approaches gain faster
    VOLUME_COMPRESS: 0.2,     // > 0: louder volume → dimmer per-splat color (prevents whiteout)
    ENERGY_CURVE: 1.15,       // exponent applied to band energy — higher = punchier
    ANCHOR_WOBBLE: 0.05,      // how much each band's anchor drifts over time
    ONSET_SENSITIVITY: 1.3,   // flux must exceed mean × this to fire onset
    ONSET_COOLDOWN_MS: 365,   // min gap between consecutive onsets
    ONSET_BURST_BASE: 3,      // splats per onset, baseline
    ONSET_BURST_GAIN: 4.5,    // extra splats per unit of smoothed volume
    SURROUND: false,          // lay the picture out the way the sound is: the middle in the middle, the sides on the sides
    SURROUND_CONTRAST: 0.6,   // how small a level difference between the channels already puts a sound on one side
    SURROUND_SPREAD: 0.6,     // how much of what sits in the middle is played at the sides too (0: only what the recording puts there)
};

// Soft-saturating brightness curve. Input: energy ≥ 0. Output: ∈ [0, gain).
// No matter how loud, the per-splat brightness can never exceed `gain`.
function softColor (energy, gain, knee) {
    return gain * (1 - Math.exp(-energy * knee));
}

// ============================================================
// PALETTE — decouples color from mode/trajectory.
//   FULL   — each band uses its own anchor hue (rainbow spread)
//   SINGLE — every splat picks a hue around `singleHue` with ±range jitter
//   MONO   — saturation = 0, brightness only (black / white / grey)
// AQUA trajectory still bumps the brightness so water tones pop.
// ============================================================
const PALETTE = {
    mode: 'FULL',          // 'FULL' | 'SINGLE' | 'MONO'
    singleHue: 0.5,        // 0..1 — base hue for SINGLE mode (0.5 = cyan)
    singleRange: 0.20,     // ±range jitter around singleHue
};

function paletteColor (bandIndex, baseIntensity) {
    // AQUA pumps brightness independently of the palette mode
    const isAqua = currentTrajectory === 'AQUA';
    const v = isAqua ? Math.min(1.0, baseIntensity * 2.0) : baseIntensity;

    if (PALETTE.mode === 'MONO') {
        return HSVtoRGB(0, 0, v);
    }
    if (PALETTE.mode === 'SINGLE') {
        let h = PALETTE.singleHue + (Math.random() - 0.5) * PALETTE.singleRange;
        h = ((h % 1) + 1) % 1;        // wrap to [0,1]
        return HSVtoRGB(h, 1.0, v);
    }
    // FULL — band anchor hue if known, else random across the spectrum
    const h = (bandIndex != null && bandIndex >= 0)
        ? BAND_ANCHORS[bandIndex].hue
        : Math.random();
    return HSVtoRGB(h, 1.0, v);
}

// Trajectory functions — given band index i and time t (seconds),
// each returns { x, y, dx, dy } where (x,y) ∈ [0,1]² is the splat
// position and (dx,dy) is a unit vector along the curve's tangent.
// The fluid will be pushed in that direction (so flow follows the path).
const TRAJECTORY = {
    // Each band at an anchor of its own, drifting a little (AUDIO.ANCHOR_WOBBLE). Called RANDOM until
    // RANDOM became the trajectory that changes effect every two bars (see RIGS).
    ANCHORS: (i, t) => {
        const ax = BAND_ANCHORS[i].baseX + Math.sin(t + i * 1.3) * AUDIO.ANCHOR_WOBBLE;
        const ay = BAND_ANCHORS[i].baseY + Math.cos(t * 0.9 + i * 0.7) * AUDIO.ANCHOR_WOBBLE;
        const ang = Math.random() * Math.PI * 2;
        return { x: ax, y: ay, dx: Math.cos(ang), dy: Math.sin(ang) };
    },
    LISSAJOUS: (i, t) => {
        const cx = 0.5, cy = 0.5;
        const rx = 0.34, ry = 0.30;
        const a = 2 + i * 0.5;        // x angular frequency
        const b = 3 + i * 0.3;        // y angular frequency
        const phi = i * 0.7;
        const T = t * 0.6;            // global slowdown
        const x = cx + rx * Math.sin(a * T + phi);
        const y = cy + ry * Math.sin(b * T);
        // dx/dT, dy/dT (tangent), then normalize
        const tx = a * Math.cos(a * T + phi);
        const ty = b * Math.cos(b * T);
        const len = Math.hypot(tx, ty) || 1;
        return { x, y, dx: tx / len, dy: ty / len };
    },
    ORBIT: (i, t) => {
        const cx = 0.5, cy = 0.5;
        const r = 0.14 + i * 0.04;    // each band on its own ring
        const speed = 0.5 + i * 0.12;
        const phi = i * (Math.PI * 2 / NUM_BANDS);
        const theta = speed * t + phi;
        const x = cx + r * Math.cos(theta);
        const y = cy + r * Math.sin(theta);
        // Tangent vector (perpendicular to radius)
        return { x, y, dx: -Math.sin(theta), dy: Math.cos(theta) };
    },
    SINE_WAVE: (i, t) => {
        // Each band travels left-right on its own horizontal lane,
        // bouncing via sin() so there's no wrap discontinuity.
        const yLane = 0.18 + (i + 0.5) / NUM_BANDS * 0.64;
        const xSpeed = 0.6;
        const x = 0.5 + 0.42 * Math.sin(xSpeed * t + i * 0.4);
        const yOmega = 3 + i * 0.4;
        const yAmp = 0.06;
        const y = yLane + yAmp * Math.sin(yOmega * t + i);
        const dx_dt = 0.42 * Math.cos(xSpeed * t + i * 0.4) * xSpeed;
        const dy_dt = yAmp * Math.cos(yOmega * t + i) * yOmega;
        const len = Math.hypot(dx_dt, dy_dt) || 1;
        return { x, y, dx: dx_dt / len, dy: dy_dt / len };
    },
    AQUA: (i, t) => {
        // Random x across the full width — don't cluster bubbles in band
        // columns (low-freq-heavy audio used to crowd the left side).
        // Slight y spread so bubbles aren't born in a perfect line.
        // Gentle horizontal drift makes them meander like jellyfish.
        const x = Math.random();
        const y = 0.03 + Math.random() * 0.04;
        const drift = (Math.random() - 0.5) * 0.18;
        const len = Math.hypot(drift, 1);
        return { x, y, dx: drift / len, dy: 1 / len };
    },
    BLINK: (i, t) => {
        // Each splat is a raindrop impact at a random (x, y) on the canvas.
        // Direction is fully random — the splat causes a tiny local turbulence
        // that the high-curl preset spins into ripple-like rings.
        const x = Math.random();
        const y = Math.random();
        const angle = Math.random() * Math.PI * 2;
        return { x, y, dx: Math.cos(angle), dy: Math.sin(angle) };
    },
    VORTEX: (i, t) => {
        // All bands feed ONE coherent whirlpool: each band rides its own ring
        // around the center, pushing tangentially (counter-clockwise) with a
        // slight inward pull so dye spirals toward the eye instead of flying
        // off. Geometry is aspect-corrected so the spiral is round on screen.
        const aspect = viewAspect();
        const r = 0.10 + (i / NUM_BANDS) * 0.26;          // height-fraction units
        const theta = t * (0.4 + i * 0.07) + i * 2.4;     // slow per-band drift
        const ca = Math.cos(theta), sa = Math.sin(theta);
        let dxA = -sa - ca * 0.25;                        // tangent + 25% inward
        let dyA =  ca - sa * 0.25;
        const len = Math.hypot(dxA, dyA) || 1;
        return {
            x: 0.5 + ca * r / aspect,
            y: 0.5 + sa * r,
            dx: (dxA / len) / aspect,
            dy: dyA / len,
        };
    },
    KALEIDO: (i, t) => {
        // Seed point for the 6-fold mirror (emitKaleido rotates the copies):
        // a random radius from the center — capped so every rotated copy
        // stays on screen for any aspect — at a random angle, pushed in a
        // blend of outward and tangential directions for petal-like swirls.
        const aspect = viewAspect();
        const radMax = Math.min(0.40, 0.45 * aspect);
        const rad = radMax * (0.18 + 0.82 * Math.random());
        const ang = Math.random() * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const mix = Math.random() * 0.8;                  // 0 = radial, 0.8 = mostly tangential
        const dxA = ca * (1 - mix) - sa * mix;
        const dyA = sa * (1 - mix) + ca * mix;
        const len = Math.hypot(dxA, dyA) || 1;
        return {
            x: 0.5 + ca * rad / aspect,
            y: 0.5 + sa * rad,
            dx: (dxA / len) / aspect,
            dy: dyA / len,
        };
    },
    COMET: (i, t) => {
        // Meteor shower: streaks spawn near the top edge and fly right-and-
        // down in near-parallel lanes; higher bands take slightly steeper
        // angles so the sky layers. (UV y = 1 is the top of the canvas.)
        const x = Math.random() * 0.55 - 0.05;
        const y = 0.70 + Math.random() * 0.28;
        const ang = -0.38 - i * 0.05 + (Math.random() - 0.5) * 0.10;
        return { x, y, dx: Math.cos(ang), dy: Math.sin(ang) };
    },
    PULSE: (i, t) => {
        // PULSE emits shader rings from the center (see applyAudioInputs);
        // position is the center and direction random-outward, only used as
        // a fallback if another code path consumes the trajectory directly.
        const ang = Math.random() * Math.PI * 2;
        return { x: 0.5, y: 0.5, dx: Math.cos(ang), dy: Math.sin(ang) };
    },
    BOUNCE: (i, t) => {
        // BOUNCE is played by its rig; this is a stand-in for it where the rigs cannot run: six drops
        // that leap along the lower half of the screen, each at its own pace.
        const u = (t * (0.8 + 0.07 * i) + i * 0.17) % 1;
        return { x: 0.2 + 0.12 * i, y: 0.25 + 2.2 * u * (1 - u), dx: 0, dy: 1 - 2 * u };
    },
    SHANSHUI: (i, t) => {
        // SHANSHUI is played by its rig; this is a stand-in for it where its shaders cannot run: mist that
        // rises in six valleys, the bass at the bottom.
        return { x: (0.13 + 0.37 * i + 0.01 * t) % 1, y: 0.12 + 0.13 * i, dx: 0.3 * Math.sin(0.4 * t + i), dy: 1 };
    },
};

let currentTrajectory = 'ANCHORS';

// ============================================================
// FILTER (post-processing layer over the canvas)
// Three flavours of effect:
//   1. CSS filters (FROST/DREAM/GRAIN/VIGNETTE) — handled by
//      .filter-overlay div + backdrop-filter / mix-blend-mode.
//   2. SVG glass-displacement filters (RIPPLE/PEBBLED/DIAMOND/MOLTEN)
//      — applied to the canvas via `filter: url(#…)`. JS patches each
//      filter's <feTurbulence> + <feDisplacementMap> + <feGaussianBlur>
//      attributes live, so the panel can mutate every variable.
//   3. Shader filters (REEDED/HALFTONE/ASCII/DITHER) — a WebGL pass over
//      the finished picture, see SHADER_FILTERS / drawFilter().
// ============================================================
const filterState = {
    name: 'NONE',
    intensity: 50,
    scale: 50,          // shader filters: feature size (flute width / dot pitch / glyph / pixel)
    // Per-glass parameters — reloaded from preset whenever the glass mode changes
    freqX: 0.018,
    freqY: 0.018,
    octaves: 3,
    seed: 5,
    blur: 0,
};

// Each glass preset bundles default values for every variable.
// baseScale = feDisplacementMap.scale at intensity=50.
const SVG_FILTERS = {
    RIPPLE:  { id: 'ripple-glass',  turbId: 'ripple-turb',  dispId: 'ripple-disp',  blurId: 'ripple-blur',
               type: 'fractalNoise', baseScale: 25,  freqX: 0.018,  freqY: 0.018,  octaves: 3, seed: 5,  blur: 0 },
    PEBBLED: { id: 'pebbled-glass', turbId: 'pebbled-turb', dispId: 'pebbled-disp', blurId: 'pebbled-blur',
               type: 'fractalNoise', baseScale: 14,  freqX: 0.050,  freqY: 0.050,  octaves: 2, seed: 7,  blur: 0 },
    DIAMOND: { id: 'diamond-glass', turbId: 'diamond-turb', dispId: 'diamond-disp', blurId: 'diamond-blur',
               type: 'turbulence',   baseScale: 22,  freqX: 0.050,  freqY: 0.050,  octaves: 1, seed: 11, blur: 0 },
    MOLTEN:  { id: 'molten-glass',  turbId: 'molten-turb',  dispId: 'molten-disp',  blurId: 'molten-blur',
               type: 'fractalNoise', baseScale: 100, freqX: 0.005,  freqY: 0.005,  octaves: 1, seed: 13, blur: 2 },
};

// True if any glass preset shares this name — used to gate panel knobs
function isGlassFilter (name) { return SVG_FILTERS[name] != null; }

// Pull the active glass preset's defaults into filterState so the panel
// knobs reflect the new baseline. Intensity is preserved.
function loadGlassPreset (name) {
    const def = SVG_FILTERS[name];
    if (!def) return;
    filterState.freqX   = def.freqX;
    filterState.freqY   = def.freqY;
    filterState.octaves = def.octaves;
    filterState.seed    = def.seed;
    filterState.blur    = def.blur;
}

function applyFilter () {
    shaderFilter = SHADER_FILTERS[filterState.name] || null;   // picked up by render()
    showGlass(filterState);
    document.querySelectorAll('.filters button').forEach(b => {
        b.classList.toggle('active', b.dataset.filter === filterState.name);
    });
}

// The filter the browser lays over the canvas, if F (see filterState) is one of those. much: how strongly, while one gives way
// to another (see WASH).
function showGlass (F, much = 1) {
    const el = document.getElementById('filter-overlay');
    if (!el) return;
    el.setAttribute('data-filter', F.name);
    el.style.setProperty('--filter-strength', F.intensity * much);

    const def = SVG_FILTERS[F.name];
    if (def) {
        canvas.style.filter = `url(#${def.id})`;
        const turb = document.getElementById(def.turbId);
        const disp = document.getElementById(def.dispId);
        const blur = document.getElementById(def.blurId);
        if (turb) {
            turb.setAttribute('type', def.type);
            turb.setAttribute('baseFrequency', `${F.freqX} ${F.freqY}`);
            turb.setAttribute('numOctaves', String(Math.max(1, F.octaves | 0)));
            turb.setAttribute('seed', String(F.seed | 0));
        }
        if (disp) {
            // Nonlinear intensity response: unchanged at 50, gentler below,
            // and considerably more dramatic toward 100 — the old linear
            // curve topped out at a tame 2× displacement.
            const k = Math.pow(F.intensity * much / 50, 1.35);
            disp.setAttribute('scale', String(def.baseScale * k));
        }
        if (blur) blur.setAttribute('stdDeviation', String(F.blur * much));
    } else {
        canvas.style.filter = '';
    }
}

// Reflect config.MATERIAL in the material tab bar. The shader side needs no
// push — render() reads config.MATERIAL every frame.
const MATERIALS = ['DEFAULT', ...Object.keys(SURFACES), 'PAPER'];
function materialName () { return MATERIALS.includes(config.MATERIAL) ? config.MATERIAL : 'DEFAULT'; }
function applyMaterial () {
    const name = materialName();
    document.querySelectorAll('.materials button').forEach(b => {
        b.classList.toggle('active', b.dataset.material === name);
    });
}

// The same for config.COMPOSITION and its tab bar.
function compositionName () { return COMPOSITIONS.includes(config.COMPOSITION) ? config.COMPOSITION : 'PLAIN'; }
function applyComposition () {
    const name = compositionName();
    document.querySelectorAll('.compositions button').forEach(b => {
        b.classList.toggle('active', b.dataset.composition === name);
    });
}

function applyAudioInputs (audio) {
    // The choreographed modes are driven by rhythm events instead of band levels. On a GPU
    // that cannot link their shaders they fall back to the code below: most to their plain
    // versions, SMOKE, INK, RAINBOW, RANDOM and MIX to the stationary anchors.
    stageFrame++;
    if (RIGS[currentTrajectory] && audio.rhythm && stampsLinked && !(currentTrajectory === 'SHANSHUI' && landPrograms.state === 'failed')) { runRig(audio); return; }
    rigCurl = 0;
    if (AUDIO.SURROUND) {
        // Surround: the three parts of the stage, each with its share of every band (see SURROUND)
        const stage = mainStage || (mainStage = newStage());
        if (audio.mainRhythm) stageFollow(stage, audio.mainRhythm, audio.mainRhythm.dt);
        if (audio.onset) { stage.onsetSide = -stage.onsetSide; stage.onset = stage.onsetSide * SPREAD_ONSET * stage.room; }
        const heard = [0, 1, 2].map(part => partBands(audio, part, stage));
        let middle = 0, sides = 0;
        audio.smoothedBands.forEach((v, i) => {
            const S = stageShares(away(audio.bandLean[i], stage.q), audio.bandSpread[i]);
            middle = Math.max(middle, v * (1 - audio.bandSpread[i]) * S[0] * together(audio.bandEven[i], stage.q)); sides = Math.max(sides, v * Math.max(S[1], S[2]));
        });
        stageOpen(stage, middle, sides, audio.mainRhythm ? audio.mainRhythm.dt : 1 / 60);
        const views = surroundViews(stage.q, stage.open), seed = (Math.random() * 4294967296) >>> 0;
        try {
            for (let part = 0; part < 3; part++) {
                stageView = views[part];
                withSeed(seed, () => bandInputs(heard[part]));
            }
        } finally { stageView = null; }
        return;
    }
    bandInputs(audio);
}

// The band levels as splats: the trajectories that are not choreographed (see TRAJECTORY).
// audio: anything with smoothedBands, smoothedVolume and onset.
function bandInputs (audio) {
    const t = performance.now() * 0.001; // seconds
    const traj = TRAJECTORY[currentTrajectory] || TRAJECTORY.ANCHORS;

    // Loud-passage compression: pull per-splat brightness down as volume rises.
    // At volume=1 with COMPRESS=0.6 → colors are scaled by 1/(1+0.6) ≈ 0.625
    const compress = 1 / (1 + audio.smoothedVolume * AUDIO.VOLUME_COMPRESS);
    // (The mode the settings are from may be shown brighter than these splats need, see modeGain.)
    const effectiveGain = AUDIO.COLOR_GAIN * compress / PRESETS[currentPresetName].BRIGHTNESS;
    const step = frameTime * 60;        // 1 at 60 frames a second: as much in a second at any other rate, like the rigs

    // Per-trajectory tweaks for the discrete-event / structured modes.
    const isAqua    = currentTrajectory === 'AQUA';
    const isBlink   = currentTrajectory === 'BLINK';
    const isKaleido = currentTrajectory === 'KALEIDO';
    const isComet   = currentTrajectory === 'COMET';
    const isPulse   = currentTrajectory === 'PULSE';
    const origRadius = config.SPLAT_RADIUS;

    for (let i = 0; i < NUM_BANDS; i++) {
        const energy = audio.smoothedBands[i];
        if (energy < AUDIO.BAND_THRESHOLD) continue;

        const e = Math.pow(energy, AUDIO.ENERGY_CURVE);

        // Stochastic gates so discrete-event modes fire as distinct events,
        // not a 360-splats-per-second continuous stream. KALEIDO's gate also
        // compensates its 6× mirror copies so GPU cost stays near other modes.
        if (isAqua    && Math.random() > e * 0.10) continue;
        if (isBlink   && Math.random() > e * 0.18) continue;
        if (isPulse   && Math.random() > e * 0.22) continue;
        if (isKaleido && Math.random() > 0.60)     continue;

        const pt = traj(i, t);

        // AQUA: gentle rising bubbles (not jets). BLINK: tiny impact pulses.
        // COMET: fast meteor streaks need extra push.
        const forceMult = isAqua ? 0.35 : isBlink ? 0.20 : isComet ? 1.5 : 1.0;
        const force = e * AUDIO.SPLAT_FORCE * forceMult * (0.5 + audio.smoothedVolume * AUDIO.VOLUME_GAIN) * step;
        const dx = pt.dx * force;
        const dy = pt.dy * force;

        const intensity = softColor(e, effectiveGain, AUDIO.COLOR_KNEE) * step;
        // Color picked by the active palette (FULL / SINGLE / MONO);
        // AQUA brightness boost is applied inside paletteColor.
        const color = paletteColor(i, intensity);

        if (isAqua) {
            // Bubble radius: small when quiet, medium when loud
            config.SPLAT_RADIUS = origRadius * (0.6 + e * 0.5 + audio.smoothedVolume * 0.3);
            splat(pt.x, pt.y, dx, dy, color);
            continue;
        }
        if (isBlink) {
            // One expanding raindrop ripple at the impact point, drawn by the
            // one-pass ring shader (true circle on screen, 2 blits total).
            const ringRadius = 0.022 + e * 0.028 + audio.smoothedVolume * 0.02;
            const ringForce = e * AUDIO.SPLAT_FORCE * 0.28 * (0.5 + audio.smoothedVolume * AUDIO.VOLUME_GAIN);
            splatRing(pt.x, pt.y, ringRadius, ringForce, color, origRadius * (0.45 + e * 0.35));
            continue;
        }
        if (isPulse) {
            // Speaker-cone rings: every band owns a radius slot out from the
            // center — bass flashes the inner rings, air the outer ones.
            const ringRadius = 0.05 + (i / NUM_BANDS) * 0.30 + audio.smoothedVolume * 0.03;
            const ringForce = e * AUDIO.SPLAT_FORCE * 0.22 * (0.5 + audio.smoothedVolume * AUDIO.VOLUME_GAIN);
            splatRing(0.5, 0.5, ringRadius, ringForce, color, origRadius * (0.35 + e * 0.3));
            continue;
        }
        if (isKaleido) {
            // 6-fold mirrored mandala: the seed splat plus 5 rotated copies.
            emitKaleido(pt.x, pt.y, dx, dy, color);
            continue;
        }
        splat(pt.x, pt.y, dx, dy, color);
    }

    if (isAqua) config.SPLAT_RADIUS = origRadius;

    if (audio.onset) {
        const burst = Math.max(1, Math.floor(AUDIO.ONSET_BURST_BASE + audio.smoothedVolume * AUDIO.ONSET_BURST_GAIN));
        audioBurst(burst, audio, effectiveGain);
    }
}

// Replacement for Pavel's multipleSplats() — same idea (random scatter) but
// brightness goes through softColor instead of the ×10 multiplier that
// blows out the screen on loud beats.
function audioBurst (amount, audio, gain) {
    const isAqua    = currentTrajectory === 'AQUA';
    const isBlink   = currentTrajectory === 'BLINK';
    const isKaleido = currentTrajectory === 'KALEIDO';
    const isComet   = currentTrajectory === 'COMET';
    const isPulse   = currentTrajectory === 'PULSE';
    for (let i = 0; i < amount; i++) {
        // Bursts are inherently punchier — push the energy term up,
        // but still through softColor so brightness can never exceed gain×1.4
        const intensity = softColor(0.8 + audio.smoothedVolume, gain * 1.4, AUDIO.COLOR_KNEE);
        // No band index — paletteColor falls back to random in FULL mode,
        // single-hue jitter in SINGLE, greyscale in MONO.
        const color = paletteColor(null, intensity);
        const f = AUDIO.SPLAT_FORCE * 1.6 * (0.4 + audio.smoothedVolume);

        if (isAqua) {
            // Burst spawns at random x along the bottom, every jet straight up
            splat(Math.random(), 0.02, 0, f, color);
            continue;
        }
        if (isBlink) {
            // Burst raindrop = a single, larger ring ripple at a random spot.
            splatRing(Math.random(), Math.random(),
                      0.035 + audio.smoothedVolume * 0.025, f * 0.25, color,
                      config.SPLAT_RADIUS * 0.55);
            continue;
        }
        if (isPulse) {
            // One hard shockwave from the center per onset — stacking
            // `amount` identical rings only adds brightness, so fire once.
            splatRing(0.5, 0.5, 0.045 + audio.smoothedVolume * 0.03,
                      f * 0.30, color, config.SPLAT_RADIUS * 0.6);
            return;
        }
        if (isKaleido) {
            // One mirrored flare set per onset (already 6 splats).
            const pt = TRAJECTORY.KALEIDO(0, 0);
            emitKaleido(pt.x, pt.y, pt.dx * f, pt.dy * f, color);
            return;
        }
        if (isComet) {
            // Extra meteors streaking in on the beat
            const pt = TRAJECTORY.COMET(Math.floor(Math.random() * NUM_BANDS), 0);
            splat(pt.x, pt.y, pt.dx * f, pt.dy * f, color);
            continue;
        }
        // Default: random scatter in random direction
        const ang = Math.random() * Math.PI * 2;
        splat(Math.random(), Math.random(), Math.cos(ang) * f, Math.sin(ang) * f, color);
    }
}

// ============================================================
// RIGS — the choreographed modes.
//
// A rig turns Rhythm's events into gestures, and a gesture has an attack and a
// body. The frame of the hit is the frame with the most new light and the
// hardest push: a column of smoke stands in the air at once, a brush stroke is
// half drawn, a ripple begins as a flash. What follows carries that motion on
// towards the next hit. Each of the eleven answers the drums in its own way:
//
//            kick / bass note        snare / a mid note            hats
//   SMOKE    the centre cannon       the outer pair, a gust back   two small vents tick
//   INK      a downstroke / short    a slash / a dot               specks
//   RAINBOW  a bow rises             a beam through a prism / bead glints
//   AQUA     the jellyfish pulse     they flash and turn / one     plankton sparkles
//   BLINK    a drop at one focus     a drop at the other / small   droplets
//   VORTEX   a new arm, a heartbeat  the core flares, a whip / a   stars
//            at the core             knot of light
//   KALEIDO  a ring of petals        petals folded in / beads      glitter at the rim
//   COMET    a bright meteor         one that bursts / a faint one sparks
//   PULSE    a ring out              a ring in / a short ring      a quick ripple
//   BOUNCE   the ring is stamped on  the ring turns / one drop     they glint
//                                    leaps for it
//   SHANSHUI a mountain rises, a     steep pillars farther back /  wild geese beat
//            wave runs along         a summit on the skyline       their wings
//            the ranges
//
// and each keeps a quiet bed going from the sustained levels, so music without
// drums still moves; the bed ducks under every kick, the way a mix does. With no
// beat at all, most of them keep a slow pulse of their own. The panel's audio
// knobs keep their meaning: Splat force scales every push, Color gain every dye,
// Burst base the weight of the hits against the bed, Band threshold and Energy
// curve gate and shape the bed, Sensitivity and Cooldown decide what counts as
// a hit.
//
// RANDOM and MIX are rigs that play these: one at a time, changing every two
// bars, or two or three at once (see playLayer).
// ============================================================
let rigState = null;        // the active rig's memory; rebuilt whenever the trajectory changes
// The stages (see SURROUND). A stage belongs to the sound that is followed, not to the effect that
// follows it: the one for the mix as a whole is shared by whatever plays it — a rig, the layers of
// MIX and RANDOM as they come and go, the band splats — and a source that is followed on its own
// (MIX with instruments) has its own. So a new effect finds the picture where the last one left it.
let mainStage = null;
const ownStages = new WeakMap();        // a source's rhythm -> its stage
let stageFrame = 0;                     // counts frames: a stage several layers share is brought up to date once a frame

// ============================================================
// SURROUND — the stereo stage: left, middle, right.
//
// With Surround on, the picture is laid out the way the sound is: a main picture
// in the middle, over the whole screen, as it is without Surround, and a wing
// at each side of it — a small picture of its own at the left edge of the
// screen and its mirror image at the right edge. All three are whatever is
// being played — a rig, a layer of MIX or RANDOM, the band splats — drawn for
// its share of the music (stageHear, partBands): the same hits at the same
// moments, each as strong as that part's share of it.
//
// Whose is what (stageShares): the middle of the mix — what is the same in both
// channels: usually the kick, the bass, a voice — is the main part's. What is
// more on one side than the other is that wing's, the more so the further over
// it is, and the main part's by as much less. What is wide (as loud left as
// right, but not the same sound: a pad, a room) is on both wings as well as in
// the middle.
//
// The main part stays with the middle-most of the sound (stageFollow). When all
// of it is on one side — a source panned by hand, a mix that leans — the main
// picture slides there, shrinking into that half as it goes, and "to the side"
// is then counted from where it is. And when there is nothing in the middle but
// something on both sides — two players, one left and one right — the wings
// take the screen between them, half each (stageOpen).
//
// Spread (the panel's Surround spread) plays the middle of the mix on the wings
// too, the way a recording is spread over more speakers than it was made for:
// the kick and what is sustained on both wings at once, quieter than in the
// middle; each hat on one wing and the next on the other; notes and snares
// likewise, less of them. The main picture loses nothing by it. With spread a
// mono source fills the stage; without it the wings show only what the
// recording itself has on its sides.
//
// On an upright screen the wings are at the top of the screen (left) and at
// the bottom (right). Where things sit and how wide they are is measured by
// StereoImage; a source can also be placed by hand (its pan, in Sources). All
// parts are given the same random numbers (withSeed), so the two wings are
// true mirror images of each other for a sound that is the same on both sides.
// ============================================================
// What spread gives the wings of a sound in the middle, at full spread:
const SPREAD_BOTH = { low: 0.5, mid: 0, high: 0 };          // of a hit, to both wings at once: the kick, and the bass
const SPREAD_HIT = { low: 0, mid: 0.7, high: 1 };           // of a hit, to one wing, the other one next time: notes, hats
const SPREAD_SNARE = 0.5;                                   // of a snare, likewise
const SPREAD_LEVEL = { low: 0.5, mid: 0.6, high: 0.8 };     // of a sustained sound, to both wings
const SPREAD_BAND = [0.5, 0.5, 0.6, 0.6, 0.8, 1];           // the same for the six display bands
const SPREAD_ONSET = 0.6;                                   // of an onset (the band splats' bursts), to one wing in turn

// The three parts: [main, left wing, right wing]. q: where the main part is, -1 (the left half) .. 0 (the
// whole screen) .. 1 (the right half). A wing is a column at its edge of the screen — 0.3 of the width
// on a 16:9 screen, never narrower for its height than a phone held upright — and the right one is
// the left one's mirror image: the main picture stands between them the way a centre speaker stands
// between the left and the right one. A rig lays itself out for the shape of its part, and what it
// draws there is scaled with it (s): its stamps as much smaller, its pushes as much weaker, as the
// figure is — a wing is a small model of the picture, and stirs the water no more than its size.
// What one part draws may run on into the next: a ring spreads across the whole screen, like the
// sound of one speaker.
// On an upright screen the wings are bands across it: the right wing stands on the bottom edge, the
// left wing is its mirror image and hangs from the top edge. There the main part, when it goes to
// one side, takes the upper or the lower half and keeps to it (clip): its floor is then in the middle
// of the screen, and what a rig keeps below its floor (the rest of the rainbow's circle) would show.
// open: how empty the middle is (see stageOpen), 0 .. 1. With nothing there — two instruments, one
// on each side — the wings take the screen between them, half each.
const WING_UPRIGHT = 0.3;       // on an upright screen: how much of the height each wing has
function surroundViews (q, open = 0) {
    const a = Math.abs(q), wide = canvas.width / canvas.height;
    if (wide >= 1) {
        const least = Math.min(0.5, Math.max(0.3, 0.5 / wide)), w = least + (0.5 - least) * open, m = 1 - 0.5 * a;
        return [
            { x0: Math.max(0, q) * 0.5, y0: 0, w: m, h: 1, fx: false, fy: false, s: Math.min(1, m * wide) },
            { x0: 0, y0: 0, w, h: 1, fx: false, fy: false, s: Math.min(1, w * wide) },
            { x0: 1 - w, y0: 0, w, h: 1, fx: true, fy: false, s: Math.min(1, w * wide) },
        ];
    }
    const h = 1 - 0.5 * a, w = WING_UPRIGHT + (0.5 - WING_UPRIGHT) * open;
    return [
        { x0: 0, y0: q < 0 ? 0.5 * a : 0, w: 1, h, fx: false, fy: false, s: h, clip: a > 0.001 },
        { x0: 0, y0: 1 - w, w: 1, h: w, fx: false, fy: true, s: w },
        { x0: 0, y0: 0, w: 1, h: w, fx: false, fy: false, s: w },
    ];
}

// What a stage remembers from frame to frame: where its main part is, which wing spread gave the last
// hit of each kind to, what each part has of each range's current hit (see stageHear), how long each
// part has had nothing to play, and how empty the middle is.
function newStage () {
    const mine = () => ({ strength: 0, env: 0, open: 0 });
    return { frame: -1, q: 0, want: 0, room: 0, there: { low: 0, mid: 0, high: 0 }, at: { low: 0, mid: 0, high: 0 },
             side: { mid: 1, high: 1 }, to: { low: 0, mid: 0, high: 0 }, snare: 0, onsetSide: 1, onset: 0, idle: [0, 0, 0],
             mine: [0, 1, 2].map(() => ({ low: mine(), mid: mine(), high: mine(), snareEnv: 0 })), rhythm: [null, null, null],
             has: [0, 0], open: 0 };
}

// Where the main part goes: to the middle-most of the sound. Each range is where its latest hit or
// its sustained sound put it, and counts for a couple of seconds after it was last heard, so the
// main part does not run after single hits. With something in the middle, or sound on both sides, it
// stays in the middle — which is where it is for nearly all recorded music, whose bass sits there.
// With everything on one side (a source panned by hand, a mix that leans) it goes to the nearest of
// it, at a walk.
function stageFollow (stage, R, dt) {
    let least = 1, most = -1, any = false;
    for (const k of ['low', 'mid', 'high']) {
        const r = R[k], now = r.sure === false ? 0 : Math.max(r.level, Math.min(1, r.env));     // a range whose place cannot be told has no say
        stage.there[k] = Math.max(now, stage.there[k] * Math.exp(-dt / 2));
        if (now > 0.05) stage.at[k] = r.env > 0.3 ? (r.pan || 0) : (r.lean || 0);
        if (stage.there[k] > 0.2) { any = true; least = Math.min(least, stage.at[k]); most = Math.max(most, stage.at[k]); }
    }
    if (any) {
        const inner = least > 0 ? least : most < 0 ? most : 0;
        stage.want = Math.sign(inner) * Math.max(0, Math.abs(inner) - 0.08) / 0.92;        // not for the small leans of an ordinary mix
    }
    stage.q += (stage.want - stage.q) * (1 - Math.exp(-dt / 0.3));
    if (stage.want === 0 && Math.abs(stage.q) < 0.002) stage.q = 0;
    stage.room = AUDIO.SURROUND_SPREAD * (1 - Math.abs(stage.q));       // a sound put to one side by hand is not thrown back across
}

// How much of a sound each of [main, left wing, right wing] has, for one `pan` away from the main part
// (-1 left .. 1 right) and `wide` across. One sound in the middle is all the main part's; the further
// to one side it is, the less of it is the main part's and the more that wing's. What is wide is on
// both wings as well — as well, not instead: a wide sound is heard all across the stage, the middle
// included, so the main picture loses nothing by it.
const SHARES = [0, 0, 0];
function stageShares (pan, wide) {
    const l = pan <= 0 ? 1 : 1 - pan, r = pan >= 0 ? 1 : 1 + pan, main = Math.min(l, r);
    SHARES[0] = main; SHARES[1] = l - (1 - wide) * main; SHARES[2] = r - (1 - wide) * main;
    return SHARES;
}
// The same for a hit, of which spread gives `to` to one wing as well (negative: the left one), the
// more the nearer the middle the hit is.
function hitShares (pan, wide, to) {
    const S = stageShares(pan, wide);
    if (to) { const i = to < 0 ? 1 : 2; S[i] = Math.max(S[i], Math.abs(to) * Math.max(0, 1 - 2 * Math.abs(pan))); }
    return S;
}
const away = (pan, q) => Math.max(-1, Math.min(1, pan - q));       // a place, counted from the main part
// Whether a sustained sound that leans to neither side really is where the main part is: in both
// channels at the same moments (see StereoImage: even) — unless the main part has gone to one side
// itself, where a sound is in one channel only.
const together = (even, q) => { const e = even === undefined ? 1 : even; return e + (1 - e) * Math.abs(q); };

// How empty the middle is (stage.open, 0 .. 1): the recording has something on its sides and next to
// nothing that is common to both channels, for a while. middle, sides: how much there is of each
// right now, 0 .. 1.
function stageOpen (stage, middle, sides, dt) {
    const keep = Math.exp(-dt / 1.2);
    stage.has[0] = Math.max(middle, stage.has[0] * keep);
    stage.has[1] = Math.max(sides, stage.has[1] * keep);
    const empty = stage.has[1] > 0.2 ? Math.max(0, 1 - stage.has[0] / (0.5 * stage.has[1])) : 0;
    stage.open += (empty - stage.open) * (1 - Math.exp(-dt / 0.7));
    if (empty === 0 && stage.open < 0.002) stage.open = 0;
}

// The rhythm as each part hears it (stage.rhythm[part]): the same hits at the same moments, each as
// strong as the part's share of it.
// Where a hit sits is still being found out in the moment after it is called, like its size (see
// Rhythm and StereoImage: on the frame of the call only its first milliseconds have been heard). So
// a part's share of a hit is settled the way the hit's size is: it has what it was given when the
// hit was called, and for the 70 ms after it can be given more, never less. A hit that turns out to
// sit further to one side than it first seemed then arrives in that wing a frame late, and nothing a
// rig has already started for it has to be taken back.
// A hit that is none of a part's still happens there, at next to no strength (never none: rigs
// divide by a hit's first size): every part then keeps the same count of beats, and the wings stay
// mirror images of each other.
const HIT_NONE = 1e-4;
// A hit's weight in a rig goes with its strength to the power 1.5 (see c.hit): a part with half of a
// hit hears it at this much of its strength, and so draws it at half its weight — the parts of a
// hit add up to the whole of it, wherever it sits.
const HIT_SHARE = 1 / 1.5;
const HIT_RELEASE = { low: 0.3, mid: 0.2, high: 0.1 };          // as RHYTHM_RANGES: how fast a hit's envelope lets go, seconds
function stageHear (stage, R) {
    const q = stage.q, dt = R.dt;
    for (let part = 0; part < 3; part++) {
        const mine = stage.mine[part], out = Object.create(R);
        let most = 0;
        for (const k of ['low', 'mid', 'high']) {
            const r = R[k], m = mine[k];
            const share = hitShares(away(r.pan || 0, q), Math.max(r.wide || 0, SPREAD_BOTH[k] * stage.room), stage.to[k])[part];
            const level = stageShares(away(r.lean || 0, q), Math.max(r.spread || 0, SPREAD_LEVEL[k] * stage.room))[part];
            const want = r.strength * Math.pow(share, HIT_SHARE);
            let hit = 0;
            m.env *= Math.exp(-dt / HIT_RELEASE[k]);
            m.open -= dt;
            if (r.struck) { m.open = 0.07; m.strength = hit = Math.max(HIT_NONE, want); }
            else if (m.open > 0 && want > m.strength) { hit = want - m.strength; m.strength = want; }
            if (m.open > 0 && m.strength > m.env) m.env = m.strength;
            out[k] = { name: k, struck: r.struck, last: r.last, hit, strength: m.strength, env: m.env, level: r.level * level };
            most = Math.max(most, share, level);
        }
        // the snare is called once, a frame or so into its hit, when where it sits is known
        mine.snareEnv *= Math.exp(-dt / 0.16);
        out.snare = R.snare > 0 ? Math.max(HIT_NONE, R.snare * Math.pow(hitShares(away(R.mid.pan || 0, q), R.mid.wide || 0, stage.snare)[part], HIT_SHARE)) : 0;
        if (out.snare > mine.snareEnv) mine.snareEnv = out.snare;
        out.snareEnv = mine.snareEnv;
        // How loud the part is: as loud as the whole where the whole is, a wing at least as loud as what it
        // has most of — and, with spread, never silent.
        const whole = away(R.pan || 0, q);
        const share = part ? Math.max(stageShares(whole, R.wide || 0)[part], most, 0.7 * stage.room) : Math.max(1 - Math.abs(whole), most);
        out.loudness = R.loudness * Math.min(1, share);
        out.drop = R.drop && mine.low.strength > 0.6 * R.low.strength;        // the drop is big whatever the kick: only where most of the kick is
        stage.rhythm[part] = out;
    }
    // What the recording itself has in the middle and on its sides: not what spread adds, and for once
    // counting a wide sound as the sides' alone (two unrelated sounds have nothing in the middle), and
    // a sustained sound for the middle only as far as both channels have it at the same moments.
    let middle = 0, sides = 0;
    for (const k of ['low', 'mid', 'high']) {
        const r = R[k], hit = Math.min(1, r.env), wide = r.wide || 0, spread = r.spread || 0;
        let S = stageShares(away(r.pan || 0, q), wide);
        middle = Math.max(middle, hit * (1 - wide) * S[0]); sides = Math.max(sides, hit * Math.max(S[1], S[2]));
        S = stageShares(away(r.lean || 0, q), spread);
        middle = Math.max(middle, r.level * (1 - spread) * S[0] * together(r.even, q)); sides = Math.max(sides, r.level * Math.max(S[1], S[2]));
    }
    stageOpen(stage, middle, sides, dt);
}

// The band levels as one part hears them (see bandInputs).
function partBands (audio, part, stage) {
    const q = stage.q, whole = away(audio.pan, q);
    return {
        smoothedBands: audio.smoothedBands.map((v, i) =>
            v * stageShares(away(audio.bandLean[i], q), Math.max(audio.bandSpread[i], SPREAD_BAND[i] * stage.room))[part]),
        smoothedVolume: audio.smoothedVolume * (part ? Math.max(stageShares(whole, audio.wide)[part], 0.7 * stage.room) : 1 - Math.abs(whole)),
        onset: audio.onset && hitShares(away(audio.onsetPan, q), audio.onsetWide, stage.onset)[part] > 0.3,
    };
}

// Random numbers that come in the same sequence every time, the one that belongs to `seed`.
function seeded (seed) {
    let a = seed | 0;
    return () => {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
// Runs fn with Math.random() giving them.
function withSeed (seed, fn) {
    const random = Math.random;
    Math.random = seeded(seed);
    try { return fn(); } finally { Math.random = random; }
}

// One rig for one frame, as the three parts of the stage (see SURROUND). holder keeps their memories
// (holder.parts); R is the rhythm it follows — own: a source's own rhythm, when that is what it
// follows, and not the mix; gain scales its dye; onKick: it starts on the kick being counted right
// now, and gets that kick. Returns the curl it asked for.
function playParts (c, holder, name, R, gain = 1, onKick = false, own = null) {
    let stage = own ? ownStages.get(own) : mainStage;
    if (!stage) { stage = newStage(); if (own) ownStages.set(own, stage); else mainStage = stage; }
    if (stage.frame !== stageFrame) {
        stage.frame = stageFrame;
        stageFollow(stage, R, R.dt);
        // spread: each hit in the middle is given to the other wing than the last of its kind
        for (const k of ['mid', 'high']) if (R[k].struck) { stage.side[k] = -stage.side[k]; stage.to[k] = stage.side[k] * SPREAD_HIT[k] * stage.room; }
        if (R.mid.struck) stage.snare = stage.side.mid * SPREAD_SNARE * stage.room;
        stageHear(stage, R);
        // how long each part has had nothing to play
        for (let part = 0; part < 3; part++) {
            const heard = stage.rhythm[part];
            const busy = Math.max(heard.low.level, heard.mid.level, heard.high.level, heard.low.env, heard.mid.env, heard.high.env, heard.snare, heard.drop ? 1 : 0);
            stage.idle[part] = busy > 0.02 ? 0 : stage.idle[part] + R.dt;
        }
    }
    const views = surroundViews(stage.q, stage.open), seed = (Math.random() * 4294967296) >>> 0;
    const kept = { S: c.S, R: c.R, dt: c.dt, step: c.step, F: c.F, gain: c.gain, punch: c.punch, duck: c.duck, seen: c.seen, aspect: c.aspect };
    let curl = 0;
    try {
        if (!holder.parts) {
            holder.parts = views.map(view => {
                stageView = view;
                return withSeed(seed, () => Object.assign({ name, jets: [], strokes: [], sweeps: [] }, RIGS[name].init()));
            });
        }
        for (let part = 0; part < 3; part++) {
            const heard = stage.rhythm[part];
            if (stage.idle[part] > 2.5) continue;         // a part with nothing to play is left alone, once what it last drew has had time to end
            rigFollow(c, onKick ? retrigger(heard) : heard);
            c.S = holder.parts[part];
            c.gain *= gain;
            const view = stageView = views[part];
            c.aspect = viewAspect();
            rigCurl = 0;
            if (view.clip) { flushStamps(); stampClip = [view.x0, view.y0, view.x0 + view.w, view.y0 + view.h]; }
            withSeed(seed, () => { RIGS[name].frame(c); runJets(c); runStrokes(c); runSweeps(c); });
            if (view.clip) { flushStamps(); stampClip = STAMP_ANYWHERE; }
            curl = Math.max(curl, rigCurl);
        }
    } finally {
        stageView = null;
        stampClip = STAMP_ANYWHERE;
        Object.assign(c, kept);
    }
    return curl;
}

// A colour from the active palette. v: brightness (may exceed 1); h: 0..1, where inside the
// palette — left out, a random place, like paletteColor().
function rigColor (v, h) {
    if (PALETTE.mode === 'MONO') return HSVtoRGB(0, 0, v);
    const u = h == null ? Math.random() : h;
    const hue = PALETTE.mode === 'SINGLE' ? PALETTE.singleHue + (u - 0.5) * PALETTE.singleRange : u;
    return HSVtoRGB(((hue % 1) + 1) % 1, 1.0, v);
}

// Evenly scattered points that never clump the way random ones do: (x, y) in [0, 1)².
function halton (i) {
    let x = 0, y = 0, f = 0.5, n = i + 1;
    for (; n > 0; n = Math.floor(n / 2), f /= 2) x += f * (n % 2);
    for (n = i + 1, f = 1 / 3; n > 0; n = Math.floor(n / 3), f /= 3) y += f * (n % 3);
    return [x, y];
}

// A jet is a short burst from a point: a push and a puff of dye on every frame of its life,
// strongest at the start. dx, dy and col are the amounts of its first frame at 60 fps.
function jet (c, x, y, dx, dy, col, radius, life) {
    c.S.jets.push({ x, y, dx, dy, col, radius, life, age: 0 });
}

function runJets (c) {
    const jets = c.S.jets;
    for (let i = jets.length - 1; i >= 0; i--) {
        const j = jets[i];
        const w = Math.pow(1 - j.age / j.life, 1.5) * c.step;
        splatPush(j.x, j.y, j.dx * w, j.dy * w, j.radius);
        if (j.col) dotDye(j.x, j.y, { r: j.col.r * w, g: j.col.g * w, b: j.col.b * w }, j.radius);
        j.age += c.dt;
        if (j.age >= j.life) jets.splice(i, 1);
    }
}

// A stroke is a line drawn fast: its head runs from (x0, y0) to (x1, y1) in `life` seconds,
// quickest at the start, leaving dots of dye `col` close enough to run together and pushing
// the fluid the way it goes.
function stroke (c, x0, y0, x1, y1, col, radius, push, life) {
    c.S.strokes.push({ x0, y0, x1, y1, col, radius, push, life, age: 0, drawn: 0 });
}

function runStrokes (c) {
    const strokes = c.S.strokes;
    for (let i = strokes.length - 1; i >= 0; i--) {
        const s = strokes[i];
        s.age += c.dt;
        const u = Math.min(1, s.age / s.life), p = 1 - (1 - u) * (1 - u);
        const lx = (s.x1 - s.x0) * c.aspect, ly = s.y1 - s.y0, len = Math.hypot(lx, ly) || 1e-6;
        const n = Math.ceil((p - s.drawn) * len / (0.5 * Math.sqrt(correctRadius(s.radius / 100))));
        for (let k = 1; k <= n; k++) {
            const q = s.drawn + (p - s.drawn) * k / n;
            dotDye(s.x0 + (s.x1 - s.x0) * q, s.y0 + (s.y1 - s.y0) * q, s.col, s.radius);
        }
        const w = s.push * (1 - u) * c.step;
        splatPush(s.x0 + (s.x1 - s.x0) * p, s.y0 + (s.y1 - s.y0) * p, lx / len * w, ly / len * w, s.radius * 1.5);
        s.drawn = p;
        if (u >= 1) strokes.splice(i, 1);
    }
}

// A sweep is a line drawn fast along any path: its head runs along path(u), u from 0 to 1, in
// `life` seconds, quickest at the start, leaving dots of dye `col` close enough to run together
// and pushing the fluid the way it goes. Its `amp` scales both, so a hit that turns out bigger
// than it first sounded can still grow it; `head` > 0 draws a brighter spot that travels with
// the head, as bright as `head` times the line; `end` runs once the head has arrived.
function sweep (c, path, col, radius, push, life, end, head = 0) {
    const s = { path, col, radius, push, life, end, head, amp: 1, age: 0, drawn: 0 };
    c.S.sweeps.push(s);
    return s;
}

function runSweeps (c) {
    const sweeps = c.S.sweeps;
    for (let i = sweeps.length - 1; i >= 0; i--) {
        const s = sweeps[i];
        s.age += c.dt;
        const u = Math.min(1, s.age / s.life), p = 1 - (1 - u) * (1 - u);
        // the stretch of path the head covered this frame, in screen heights
        let len = 0, [ax, ay] = s.path(s.drawn);
        for (let k = 1; k <= 4; k++) {
            const [bx, by] = s.path(s.drawn + (p - s.drawn) * k / 4);
            len += Math.hypot((bx - ax) * c.aspect, by - ay); ax = bx; ay = by;
        }
        const n = Math.ceil(len / (0.5 * Math.sqrt(correctRadius(s.radius / 100))));
        const col = { r: s.col.r * s.amp, g: s.col.g * s.amp, b: s.col.b * s.amp };
        for (let k = 1; k <= n; k++) {
            const [x, y] = s.path(s.drawn + (p - s.drawn) * k / n);
            dotDye(x, y, col, s.radius);
        }
        const [hx, hy] = s.path(p), [tx, ty] = s.path(Math.max(0, p - 0.02));
        if (s.head > 0) { const h = s.head * (1 - u); dotDye(hx, hy, { r: col.r * h, g: col.g * h, b: col.b * h }, s.radius * 1.4); }
        const dx = (hx - tx) * c.aspect, dy = hy - ty, d = Math.hypot(dx, dy) || 1e-6, w = s.push * s.amp * (1 - u) * c.step;
        splatPush(hx, hy, dx / d * w, dy / d * w, s.radius * 1.5);
        s.drawn = p;
        if (u >= 1) { sweeps.splice(i, 1); if (s.end) s.end(); }
    }
}

// A ripple that really travels: each frame it is drawn at its new radius and what it drew the
// frame before is taken back (as negative dye, less what the water lost in between), all but a
// share `wake` that is left to glow and fade behind it. It leaves fast and slows as it spreads,
// fading as it goes. reach: how far it gets, in screen heights (negative: it shrinks); glow: how
// bright it may get, in shares of the panel's colour gain; delay: seconds before it sets off.
// A ripple object with a `base` starts from that radius instead of 0.02 (the rainbow's bands).
function ripple (list, x, y, amp, reach, life, thick, glow, wake, hue, delay = 0) {
    const p = { x, y, amp, reach, life, thick, glow, wake, hue, age: -delay, last: 0, rad: 0 };
    list.push(p);
    if (list.length > 24) list.shift();
    return p;
}

function runRipples (c, list) {
    const kept = 1 / (1 + dyeFade() * lastStepDt);     // what is left of last frame's dye
    for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += c.dt;
        if (p.age <= 0) continue;                                       // not off yet
        const u = p.age / p.life;
        if (u >= 1) { list.splice(i, 1); continue; }
        const rad = (p.base == null ? 0.02 : p.base) + p.reach * (1 - Math.pow(1 - u, 2.2));
        const v = softColor(p.amp * Math.pow(1 - u, 2.2) * 1.3, c.gain * p.glow, AUDIO.COLOR_KNEE);
        const taken = Math.pow(1 - p.wake, Math.max(1, c.step)) * kept;     // a frame that stands for several leaves what they would have
        const view = stageView || (composition.grow !== 1 ? WHOLE_SCREEN : null);
        if (v > 0.0005 && !view) ringDye(p.x, p.y, rad, rigColor(v, p.hue), c.r * p.thick, rad - p.rad, [p.last > 0 ? -(p.last / v) * taken : 0, 0, 0]);
        else if (v > 0.0005) {
            // In a part of the stage (see SURROUND), which may have moved since the last frame, or with the whole
            // picture on the move (see PUSH): the ring it drew then is taken back where that is now, and the new
            // one drawn where the part is now.
            const col = rigColor(v, p.hue), back = p.last > 0 && p.seen ? -(p.last / v) * taken : 0;
            const x = view.x0 + view.w * (view.fx ? 1 - p.x : p.x), y = view.y0 + view.h * (view.fy ? 1 - p.y : p.y);
            const size = rad * view.s, variance = correctRadius(c.r * p.thick / 100.0) * view.s * view.s;
            let was = p.seen;
            if (was && composition.grow !== 1) {
                const g = composition.grow, [wx, wy] = carried(was.x, was.y);
                was = { x: wx, y: wy, size: was.size * g, variance: was.variance * g * g };
            }
            if (back && (Math.abs(was.x - x) + Math.abs(was.y - y) > 1e-7 || Math.abs(was.variance - variance) > 1e-9 * variance || Math.abs(was.size - p.rad * view.s) > 1e-7)) {
                stamp(STAMP_RING, was.x, was.y, was.size, 3.5 * Math.sqrt(was.variance), { r: col.r * back, g: col.g * back, b: col.b * back }, was.variance, 0, 0, 0, 0);
                stamp(STAMP_RING, x, y, size, 3.5 * Math.sqrt(variance), col, variance, 0, 0, 0, 0);
            } else stamp(STAMP_RING, x, y, size, 3.5 * Math.sqrt(variance), col, variance, (rad - p.rad) * view.s, back, 0, 0);
            p.seen = { x, y, size, variance };
        }
        if (!(v > 0.0005)) p.seen = null;
        p.last = v > 0.0005 ? v : 0; p.rad = rad;
    }
}

// ============================================================
// WATER — the pond the Blink mode drips into.
//
// The surface of a pond is kept as a field of heights (water.field: r = how
// high the water stands at a cell, g = how fast that is changing) and moved
// the way water moves: every cell is pulled towards the mean of its
// neighbours. So a disturbance spreads as rings, rings pass through one
// another and add up where they cross, short ripples die sooner than long
// ones, and all of them die away with time and at the edge of the screen,
// where the pond goes on. (The wave equation, stepped a few times a frame.
// Lengths are in short sides of the screen.)
//
// A drop (waterDrop) pushes the water down where it lands — a dip with a rim
// round it, as much water going up as down — and the dip springs back,
// overshoots and settles: the middle bobs up and down a few times, quicker
// for a small drop, and every bob sends a ring out. That is why a drop
// leaves a train of rings, close together and fading, and not one.
//
// The display shaders draw the surface over the picture (WATER in
// displayShaderSource and surfaceShaderSource): light and dark by the slope
// of the water, and the picture under it shifted by the same slope.
// The pond shows while a mode keeps it (pond(), every frame: water.amount)
// and goes a moment after; while it does not show, none of this runs.
// ============================================================
const WATER = {
    ROWS: isMobile() ? 224 : 320,       // cells across the short side of the screen
    SPEED: 0.45,                        // how fast a ring travels, short sides a second
    CALM: 1.5,                          // seconds in which a ring dies to a third
    LINGER: 0.5,                        // seconds the pond stays whole after it was last asked for (see pond), before it goes
    SHORE: 0.06,                        // how far in from the edge the water starts to be let out
    RELIEF: 0.009,                      // how steep the display takes the water to be: slope per height difference over a short side
    BEND: 0.035,                        // how far a slope shifts the picture under it, short sides per unit slope
};
const WATER_BATCH = Math.max(1, Math.min(8, gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) - 8));

const waterStepProgram = new Program(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uWater;
    uniform vec4 move;          // x: the pull towards the neighbours, y: the pull back to level, z: how much of the motion is kept, w: the time step
    uniform vec2 shore;         // how many times the shore's width fits into the screen, across and up

    void main () {
        vec2 w = texture2D(uWater, vUv).xy;
        float around = texture2D(uWater, vL).x + texture2D(uWater, vR).x + texture2D(uWater, vT).x + texture2D(uWater, vB).x - 4.0 * w.x;
        float rate = (w.y + around * move.x - w.x * move.y) * move.z;
        float height = w.x + rate * move.w + around * 0.01;         // (the last: ripples a few cells long smooth out soonest)
        // the pond goes on beyond the screen: what reaches the edge is let out, not sent back
        vec2 e = min(vUv, 1.0 - vUv) * shore;
        float gone = 1.0 - clamp(min(e.x, e.y), 0.0, 1.0);
        float keep = 1.0 - 0.12 * gone * gone;
        gl_FragColor = vec4(height * keep, rate * keep, 0.0, 1.0);
    }
`));
const waterDropProgram = new Program(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uWater;
    uniform float aspectRatio;
    uniform int count;
    uniform vec4 drops[${WATER_BATCH}];     // x, y, 1 / (2 * width^2) with the width in screen heights, how far the water is pushed up (down: negative)

    void main () {
        vec2 w = texture2D(uWater, vUv).xy;
        float push = 0.0;
        for (int i = 0; i < ${WATER_BATCH}; i++) {
            if (i >= count) break;
            vec4 d = drops[i];
            vec2 p = vUv - d.xy;
            p.x *= aspectRatio;
            float q = dot(p, p) * d.z;
            if (q > 9.0) continue;
            push += d.w * (1.0 - q) * exp(-q);          // a dip with a rim round it: as much water goes up as down
        }
        gl_FragColor = vec4(w.x + push, w.y, 0.0, 1.0);
    }
`));
// The pond carried along with the picture (see PUSH). Its short ripples are a few cells long, and would be gone
// in a moment if the heights were only averaged between cells sixty times a second: so the curve through the
// four nearest cells is taken each way (Catmull-Rom).
const waterCarryMaterial = new Material(baseVertexShader, `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uWater;
    uniform vec2 texelSize;
    uniform vec4 carry;

    vec4 weights (float f) {
        return 0.5 * vec4(f * (f * (2.0 - f) - 1.0), f * f * (3.0 * f - 5.0) + 2.0, f * (f * (4.0 - 3.0 * f) + 1.0), f * f * (f - 1.0));
    }
    vec2 row (vec2 cell, vec4 w) {
        return w.x * texture2D(uWater, (cell + vec2(-0.5, 0.5)) * texelSize).xy + w.y * texture2D(uWater, (cell + vec2(0.5, 0.5)) * texelSize).xy
             + w.z * texture2D(uWater, (cell + vec2(1.5, 0.5)) * texelSize).xy + w.w * texture2D(uWater, (cell + vec2(2.5, 0.5)) * texelSize).xy;
    }

    void main () {
        vec2 uv = vUv + mat2(carry.xy, carry.zw) * (vUv - 0.5), at = uv / texelSize - 0.5, cell = floor(at);
        vec4 across = weights(at.x - cell.x), up = weights(at.y - cell.y);
        gl_FragColor = vec4(up.x * row(cell + vec2(0.0, -1.0), across) + up.y * row(cell, across)
                          + up.z * row(cell + vec2(0.0, 1.0), across) + up.w * row(cell + vec2(0.0, 2.0), across), 0.0, 1.0);
    }
`);
const waterLinked = [waterStepProgram, waterDropProgram].every(p => gl.getProgramParameter(p.program, gl.LINK_STATUS));
const waterBatch = new Float32Array(WATER_BATCH * 4);

// Whether there is a pond on this GPU: its own two shaders, and the display's with the water in it.
function waterReady () {
    if (waterDisplay === null) {
        waterDisplay = waterLinked && useVariant(displayMaterial, ['WATER']);
        updateKeywords();
    }
    return waterDisplay;
}

// The pond, made or brought to the size of the screen, and kept showing.
function pond () {
    const res = getResolution(WATER.ROWS);
    if (!water) water = { field: null, drops: [], amount: 0, since: 0, wet: false };
    if (!water.field || water.field.width !== res.width || water.field.height !== res.height) {
        const rg = ext.formatRG, filtering = ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST;
        gl.disable(gl.BLEND);
        water.field = water.field ? resizeDoubleFBO(water.field, res.width, res.height, rg.internalFormat, rg.format, ext.halfFloatTexType, filtering)
                                  : createDoubleFBO(res.width, res.height, rg.internalFormat, rg.format, ext.halfFloatTexType, filtering);
    }
    water.since = 0;
    return water;
}

// A drop lands at (x, y). size: how wide the dip it makes is, in screen heights; depth: how far down it
// pushes the water; pitch: how many times a second the middle then bobs; ring: the seconds in which
// the bobbing dies to a third. Returns the drop: whoever let it fall may add to its depth while the
// hit that made it is still showing its size.
function waterDrop (x, y, size, depth, pitch, ring) {
    const W = pond(), v = stageView, x0 = x, y0 = y;         // (x0, y0): where it is for whoever let it fall
    if (v) {
        // in a part of the stage (see SURROUND): a small model of the drop, with the rings as much finer
        x = v.x0 + v.w * (v.fx ? 1 - x : x); y = v.y0 + v.h * (v.fy ? 1 - y : y);
        size *= v.s; depth *= v.s; pitch /= v.s; ring *= v.s;
    }
    const d = { x, y, x0, y0, k: 1 / (2 * size * size), depth, pitch, ring, age: 0, at: 0 };
    W.drops.push(d);
    return d;
}

function calmWater () {
    if (!water) return;
    water.drops.length = 0;
    if (!water.field) return;
    for (const f of [water.field.read, water.field.write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }
}

// One frame of the pond: the drops push, the water moves.
function stepWater (dt) {
    const W = water;
    if (!W || !W.field) return;
    // the pond comes up in half a second, and is gone a second and a half after whoever kept it left
    W.since += dt;
    const on = W.since < WATER.LINGER;
    W.amount = on ? Math.min(1, W.amount + dt / 0.5) : Math.max(0, W.amount - dt / 1.0);
    if (W.amount === 0) {
        if (W.wet) { W.wet = false; calmWater(); }
        return;
    }
    W.wet = true;
    gl.disable(gl.BLEND);
    if (composition.grow !== 1 && useVariant(waterCarryMaterial, [])) {
        const u = waterCarryMaterial.uniforms;
        waterCarryMaterial.bind();
        gl.uniform1i(u.uWater, W.field.read.attach(0));
        gl.uniform2f(u.texelSize, W.field.texelSizeX, W.field.texelSizeY);
        gl.uniform4f(u.carry, ...carryUniform());
        blit(W.field.write);
        W.field.swap();
        for (const d of W.drops) [d.x, d.y] = carried(d.x, d.y);
    }
    // What the drops do this frame: each holds the water where its middle now is — down at first, then
    // up past level, and so on — and has let go of it when it has settled.
    let n = 0;
    const flush = () => {
        if (!n) return;
        const u = waterDropProgram.uniforms;
        waterDropProgram.bind();
        gl.uniform1i(u.uWater, W.field.read.attach(0));
        gl.uniform1f(u.aspectRatio, canvas.width / canvas.height);
        gl.uniform1i(u.count, n);
        gl.uniform4fv(u['drops[0]'], waterBatch);
        blit(W.field.write);
        W.field.swap();
        n = 0;
    };
    for (let i = W.drops.length - 1; i >= 0; i--) {
        const d = W.drops[i], over = d.age > 5 * d.ring;
        const to = over ? 0 : -d.depth * Math.cos(6.2832 * d.pitch * d.age) * Math.exp(-d.age / d.ring);
        const push = to - d.at;
        d.at = to; d.age += dt;
        if (over) W.drops.splice(i, 1);
        if (!(Math.abs(push) > 1e-5)) continue;
        waterBatch[n * 4] = d.x; waterBatch[n * 4 + 1] = d.y; waterBatch[n * 4 + 2] = d.k; waterBatch[n * 4 + 3] = push;
        if (++n === WATER_BATCH) flush();
    }
    flush();
    // The water moves: in steps short enough for a ring to cross about half a cell in each.
    const speed = WATER.SPEED * WATER.ROWS;         // cells a second
    const steps = Math.max(1, Math.ceil(speed * dt / 0.6)), h = dt / steps, wide = canvas.width / canvas.height;
    const u = waterStepProgram.uniforms;
    waterStepProgram.bind();
    gl.uniform2f(u.texelSize, W.field.texelSizeX, W.field.texelSizeY);
    gl.uniform4f(u.move, speed * speed * h, 2.25 * h, Math.exp(-h * 2.2 / WATER.CALM), h);
    gl.uniform2f(u.shore, Math.max(1, wide) / WATER.SHORE, Math.max(1, 1 / wide) / WATER.SHORE);
    for (let i = 0; i < steps; i++) {
        gl.uniform1i(u.uWater, W.field.read.attach(0));
        blit(W.field.write);
        W.field.swap();
    }
}

// Whether the display has a surface to draw, and what it needs for it. unit: the texture unit to use.
function waterShows () { return !!(water && water.field && water.amount > 0 && waterDisplay); }
function waterUniforms (uniforms, unit) {
    const f = water.field;
    gl.uniform1i(uniforms.uWater, f.read.attach(unit));
    gl.uniform2f(uniforms.waterTexel, f.texelSizeX, f.texelSizeY);
    gl.uniform4f(uniforms.waterLook, water.amount, WATER.RELIEF * WATER.ROWS / 2, WATER.BEND * WATER.ROWS, 0);
    if (uniforms.waterTint) {
        // the light on the water takes the palette's colour: white for MONO, the chosen hue for SINGLE, a cool sky otherwise
        const t = PALETTE.mode === 'MONO' ? { r: 1, g: 1, b: 1 } : PALETTE.mode === 'SINGLE' ? HSVtoRGB(((PALETTE.singleHue % 1) + 1) % 1, 0.62, 1) : { r: 0.72, g: 0.86, b: 1 };
        gl.uniform3f(uniforms.waterTint, t.r, t.g, t.b);
    }
}

// ============================================================
// BEAT CLOCK — where the music is between its beats, for what has to land on
// them (see RIGS.BOUNCE). It keeps the hits of the last eight seconds: the
// spacing at which they repeat best is the beat, and where in it they pile up
// is where it falls. `at` counts beats, a whole number on each. It never
// jumps: it is drawn towards the music a little at a time, and through a
// passage nobody drums in it runs on by itself.
// ============================================================
class BeatClock {
    constructor () {
        this.hits = new Float32Array(512);      // how much was struck in each sixtieth of a second, written round and round
        this.marks = new Float32Array(512);     // the same for what marks the beat: kicks and snares
        this.slot = 0;                          // the sixtieth being written
        this.beat = 0.5;                        // seconds from one beat to the next
        this.at = 0;
        this.owed = 0;                          // how far it still has to be drawn, in beats
        this.next = 0;                          // when it works the beat out again, s
        this.sure = 0;                          // how often in a row it found the beat it has
        this.rival = 0; this.wins = 0;          // another that has looked better of late, and how often in a row
    }

    // t: seconds. R: the rhythm it follows.
    hear (t, dt, R) {
        const N = this.hits.length, slot = Math.floor(t * 60);
        if (slot < this.slot || slot - this.slot > N) { this.hits.fill(0); this.marks.fill(0); this.slot = slot; this.next = t; }
        while (this.slot < slot) { this.slot++; this.hits[this.slot % N] = this.marks[this.slot % N] = 0; }
        this.hits[slot % N] += Math.min(1.3, R.low.hit) + 0.7 * Math.min(1.3, R.mid.hit) + 0.35 * Math.min(1, R.high.hit);
        this.marks[slot % N] += Math.pow(Math.min(1.3, R.low.hit), 2) + 0.8 * Math.min(1.3, R.snare) + 0.1 * Math.min(1, R.high.hit);
        if (t >= this.next) { this.next = t + 0.25; this.listen(); }
        const pull = this.owed * (1 - Math.exp(-dt / 0.35));
        this.owed -= pull;
        this.at += dt / this.beat + pull;
    }

    listen () {
        const N = this.hits.length, again = new Float32Array(388);
        // newest first, each hit spread over its neighbours: nobody plays to a sixtieth of a second
        const lately = from => {
            const hit = k => k < 0 || k >= N ? 0 : from[(this.slot - k + 2 * N) % N];
            return Float32Array.from({ length: N }, (_, k) => 0.5 * hit(k) + 0.25 * (hit(k - 1) + hit(k + 1)));
        };
        const x = lately(this.hits), marks = lately(this.marks);
        const between = (a, k) => { const i = Math.floor(k), f = k - i; return a[i] * (1 - f) + a[i + 1] * f; };
        // how well the hits repeat after so many sixtieths, and so how good a beat of that length is: the music comes back
        // after one, two, four and eight of them, its kicks and snares above all, and most of it is played near 120 a minute
        for (let lag = 0; lag < 388; lag++) {
            for (let k = 0; k + lag < N; k++) again[lag] += x[k] * x[k + lag] + 2 * marks[k] * marks[k + lag];
            again[lag] *= N / (N - lag);
        }
        if (again[0] < 1) return;
        const good = b => (1.8 * between(again, b) + 1.3 * between(again, 2 * b) + between(again, 4 * b) + between(again, 8 * b)) * Math.exp(-0.5 * Math.pow(Math.log2(b / 30) / 0.95, 2));
        const search = (from, to, step) => { let best = from, most = -1; for (let b = from; b <= to; b += step) { const g = good(b); if (g > most) { most = g; best = b; } } return { b: best, g: most }; };
        const any = search(24, 48, 0.25), same = search(this.beat * 60 * 0.97, Math.min(49, this.beat * 60 * 1.03), 0.05);
        if (any.g < 0.5 * again[0]) return;                 // no beat to be made out
        // the one it has, or another if that is clearly better, and stays so for a second and a half where it had been sure of its own
        let b = same.b;
        if (same.g > 0.85 * any.g) { this.sure++; this.wins = 0; this.beat += (b / 60 - this.beat) * 0.3; }
        else {
            this.wins = Math.abs(any.b / this.rival - 1) < 0.04 ? this.wins + 1 : 1; this.rival = any.b;
            if (this.sure >= 8 && this.wins < 6) return;
            b = search(any.b - 0.5, any.b + 0.5, 0.05).b;
            this.beat = b / 60; this.sure = this.wins = 0;
        }
        // where in it they pile up, `ago` being how long since the last beat fell; for the place it has now, a little less will do
        const pile = o => { let sum = 0; for (let k = o, w = 1; k < N - 1; k += b, w *= 0.9) sum += w * between(marks, k); return sum; };
        const now = this.at + this.owed;
        let ago = (now - Math.floor(now)) * b, most = 1.25 * Math.max(pile(ago), pile(Math.max(0, ago - 1)), pile(ago + 1));
        const here = ago;
        for (let o = 0; o < b; o += 0.5) { const sum = pile(o), near = Math.abs(o - here) < 2; if (sum * (near ? 1.25 : 1) > most) { most = sum * (near ? 1.25 : 1); ago = o; } }
        const off = ago / b - now;
        this.owed += 0.5 * (off - Math.round(off));
    }
}

// ============================================================
// LIQUID — the ring the Bounce mode plays on.
//
// A ring of liquid lies on a black mirror, and twelve drops leap out of it.
// Each draws a neck up behind it, which grows thin and parts: the drop pulls
// its end of it in, the stump falls back. On the way down it trails a long
// tail; it falls into the ring and is gone in it, and the wave it makes runs
// round the ring both ways.
//
// Everything is one liquid, so nothing here ever jumps. A drop follows a path
// that is smooth all the way, through the ring included (leap). Whatever
// happens to it — a kick, a note, a turn of the ring, a new start — gives it a
// new path, or a higher one, and it is eased over from where it is and from
// the speed it has (ease). Its tail, the stump, the ring and its own wobble
// are springs that follow after.
//
// It is drawn over the picture of the fluid as solid things in front of a
// camera: the floor, then each drop with its twelfth of the ring, from the
// back to the front, then the spray (liquidDraw). A pixel finds the surface by
// walking along its ray until it meets it (liquidDropSource). What the drops
// do to the fluid — the mist over the ring — is up to the rig.
//
// Lengths are in radii of the ring; x goes to the right, y up from the floor,
// z towards the viewer. A place on the ring is a turn, 0..1.
// ============================================================
const LIQUID = {
    DROPS: TONES,           // one for each pitch range
    CELLS: 128,             // places round the ring its height is kept at
    DROP: 0.088,            // radius of a drop at rest
    RIM: 0.044,             // half the width of the ring
    LEVEL: 0.028,           // how high it stands when it is calm
    TALL: 0.30,             // the highest a wave in it can stand
    EYE: 6.5,               // how far off the camera is
    UNDER: 0.17,            // seconds a drop is gone in the ring between two leaps
    WAVES: 16,              // rings on the floor at a time, at most
    BEADS: 24,              // drops of spray at a time, at most
};

const stepUp = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
// Draws o[x], which moves with speed o[v], to `to`: as fast as it can without shooting past. quick: 1 / seconds.
function ease (o, x, v, to, quick, dt) {
    const e = Math.exp(-quick * dt), d = o[x] - to, k = (o[v] + quick * d) * dt;
    o[x] = to + (d + k) * e;
    o[v] = (o[v] - quick * k) * e;
}
// The height of a leap, 1 at the top. u: 0..1 through it, the first `under` of it spent in the ring. Its speed never jumps.
function leap (u, under) {
    const up = 0.54;                            // the way up takes a little longer than the way down
    if (u >= under) {
        const w = (u - under) / (1 - under), s = w < up ? 1 - w / up : (w - up) / (1 - up);
        return 1 - s * s;
    }
    const w = u / under, fall = 2 * under / ((1 - up) * (1 - under)), rise = 2 * under / (up * (1 - under));      // the speeds it comes with and has to leave with
    return -fall * w * (1 - w) * (1 - w) - rise * w * w * (1 - w);
}

function newLiquid () {
    const drops = [];
    for (let i = 0; i < LIQUID.DROPS; i++) drops.push({
        i, leaps: 16 + Math.min(i, LIQUID.DROPS - i),       // how many it makes in 32 beats: neighbours differ by one, all the way round
        y: -0.13, vy: 0,                                    // its height and speed
        off: 0, offV: 0, moved: false,                      // how far it still is from its path; whether the path has just changed under it
        goal: 0, high: 0, highV: 0,                         // how high its leaps are to go, and go
        shift: 0,                                           // how far it is out of the common count, in leaps: it leapt for a note
        call: 0, light: 0,                                  // what a note still asks of it; how much it glows
        held: false, slip: 0, slipTop: 0, part: 0.5,        // whether a neck still ties it to the ring; at what height that parts
        neck: 0, end: 1,                                    // how thick the neck is; how round the loose end
        tail: -0.13, tailV: 0, top: 0, topV: 0,             // heights of its tail, and of the stump on the ring
        wobble: 0, wobbleV: 0, sunk: 1, turn: 0, turnV: 0,
        hx: 0, hz: 0, tx: 0, tz: 0, sx: 0, sz: 0,           // how far head, tail and stump are from its place in the ring
        size: 1, next: 1,                                   // how much liquid is in it, and will be in its next leap
        seed: (i * 0.618) % 1,
    });
    return {
        drops, clock: new BeatClock(), beat: 0.5, start: 0, turn: 0, turnV: 0, turnTo: 0, drift: 0.04, pump: 0, pumpV: 0, flash: 0, glint: 0,
        ring: new Float32Array(LIQUID.CELLS), ringV: new Float32Array(LIQUID.CELLS), waves: [], beads: [], stamped: null,
        bytes: new Uint8Array(LIQUID.CELLS * 4), texture: null, look: null, view: null, show: 0, silent: 9, fed: false, landed: [],
    };
}

// How the ring lies in a picture of this shape: where its middle is, how long its radius is (in heights of the
// picture), how far the camera looks down on it, and how much taller things are drawn where there is height to spare.
function liquidLook (aspect) {
    const unit = Math.min(0.47, 0.405 * aspect), tall = Math.min(2, Math.max(1, 0.49 / unit));
    return { unit, tall, aspect, x: 0.5, y: 0.27 + 0.05 * (tall - 1), pitch: 0.32 + 0.12 * (tall - 1), size: LIQUID.DROP * (1 + 0.25 * (tall - 1)) };
}
// A point of the scene on the plane through the middle of the ring, as the camera sees it, and how much nearer it is than that.
function liquidSee (look, x, y, z) {
    const s = Math.sin(look.pitch), c = Math.cos(look.pitch), b = y - LIQUID.EYE * s, d = z - LIQUID.EYE * c, near = -LIQUID.EYE / (b * s + d * c);
    return [x * near, (b * c - d * s) * near, near];
}
// The same in fractions of the picture, for the dye.
function liquidPlace (look, x, y, z) {
    const p = liquidSee(look, x, y, z);
    return [look.x + p[0] * look.unit / look.aspect, look.y + p[1] * look.unit, p[2]];
}

// The ring is pushed at a place: by how much, how wide (radians), and what of it: its height or its speed.
function ringPush (field, turn, amount, wide) {
    const n = LIQUID.CELLS, at = turn * n, s = wide / 6.2832 * n, r = Math.ceil(3 * s);
    for (let k = -r; k <= r; k++) {
        const c = Math.round(at) + k, d = (c - at) / s;
        field[((c % n) + n) % n] += amount * Math.exp(-0.5 * d * d);
    }
}
function floorWave (L, x, z, from, speed, life, strong, turn, wide) {
    if (L.waves.length >= LIQUID.WAVES) L.waves.shift();
    const w = { x, z, r: from, speed, life, strong, turn, wide, age: 0 };
    L.waves.push(w);
    return w;
}
function bead (L, x, y, z, vx, vy, vz, r, turn) {
    if (L.beads.length >= LIQUID.BEADS) L.beads.shift();
    L.beads.push({ x, y, z, vx, vy, vz, r, turn, age: 0 });
}

// One frame of it. play: what the music does. rest: how high the drops leap by themselves (0: they stay in the ring),
// lift: how much more for the kicks, notes: what the notes may add, busy: how much there is a beat to keep to (0..1); and what
// happens on this frame: kick, snare, hat (how hard), drop, tones.
function liquidMove (L, dt, play) {
    const n = LIQUID.DROPS, { tall, size } = L.look;
    L.landed.length = 0;
    // the beat it moves by: that of its clock, and if the clock has found another, all drops go over to it
    if (Math.abs(L.clock.beat / L.beat - 1) > 0.03) { L.beat = L.clock.beat; for (const d of L.drops) d.moved = true; }
    const beat = L.beat += (L.clock.beat - L.beat) * (1 - Math.exp(-dt / 0.5));
    if (play.drop) {
        // all start again together, now
        L.clock.at = L.start = Math.round(L.clock.at); L.clock.owed = 0;
        for (const d of L.drops) { d.shift = 0; d.moved = true; }
    }
    if (play.kick > 0) {
        // the ring is stamped on: it springs, light runs out over the floor and in, and the drops are flung higher
        L.pumpV += 1.6 * play.kick;
        L.flash = Math.min(1.3, L.flash + play.kick);
        if (play.stamp || !L.stamped) L.stamped = [floorWave(L, 0, 0, 1, 2.2, 0.9, 0, -1, 0.05), floorWave(L, 0, 0, 1, -1.8, 0.75, 0, -1, 0.04)];
        L.stamped[0].strong += 0.55 * play.kick; L.stamped[1].strong += 0.40 * play.kick;
        for (const d of L.drops) { d.wobbleV -= 4 * play.kick; ringPush(L.ringV, d.i / n, 0.42 * play.kick, 0.09); }
    }
    if (play.snare > 0) L.turnTo += 1 / n;
    L.flash *= Math.exp(-dt / 0.14);
    L.glint = Math.max(play.hat, L.glint * Math.exp(-dt / 0.10));
    L.pumpV += (-170 * L.pump - 12 * L.pumpV) * dt; L.pump += L.pumpV * dt;
    L.drift += 0.012 * dt;
    ease(L, 'turn', 'turnV', L.turnTo, 9, dt);
    const round = 1 + 0.35 * L.pump, slowest = 2 * beat - LIQUID.UNDER;

    for (const d of L.drops) {
        const time = 32 / d.leaps * beat, under = LIQUID.UNDER / time, reach = 1.1 * Math.pow((time - LIQUID.UNDER) / slowest, 1.05);      // the longer leaps go higher
        const through = (at, shift) => { const u = d.leaps * (at - L.start) / 32 + shift + under; return u - Math.floor(u); };       // 0..1 through its leap
        const R = size * d.size;
        let u = through(L.clock.at, d.shift);

        // a note calls its drop: one in the ring, or still tied to it while nothing else keeps it to the beat, leaps at once;
        // one on its way up goes higher; one on its way down does so the next time
        const note = play.tones ? play.tones[d.i].hit : 0;
        if (note > 0) {
            d.call = Math.max(d.call, note); d.light = Math.max(d.light, note);
            d.wobbleV -= 4 * note;
            ringPush(L.ringV, d.i / n, 0.3 * note, 0.10);
            if (u < under || (play.busy < 0.5 && (d.held || d.y < 2 * R))) { d.shift += under - u; d.moved = true; u = under; }
        }
        d.light *= Math.exp(-dt / 0.22);
        d.shift -= (d.shift - Math.round(d.shift)) * play.busy * (1 - Math.exp(-dt / 3));       // back into the common count

        // how high: changed for the better while it rises, and for the worse only while it is in the ring
        const best = play.rest * reach + play.lift * L.flash * play.busy * reach + play.notes * Math.sqrt(d.call), goal = best < 0.24 ? 0 : tall * Math.min(1.12, best);       // a drop that would hardly show its head stays in
        if (u <= under || (goal > d.goal && d.vy > 0)) d.goal = goal;
        if (u >= under && d.vy < 0) d.call *= Math.exp(-dt / 0.15);
        ease(d, 'high', 'highV', d.goal, 15, dt);
        const down = 1.7 * R * (1 - stepUp(0.02, 0.2, d.high));                                  // with no leap to make it stays under
        const path = v => d.high * leap(v, under) - down;
        if (d.moved) {
            // on another path now: what it was off that path a frame ago, in height and in speed, is what is left to ease away
            const past = path((u - dt / time + 1) % 1);
            d.off = d.y - past; d.offV = d.vy - (path(u) - past) / dt;
            d.moved = false;
        }
        ease(d, 'off', 'offV', 0, 11, dt);
        const y = path(u) + d.off, vy = (y - d.y) / dt, was = d.y;
        d.y = y; d.vy = vy;

        // its place in the ring; in the air it comes round after the ring
        const at = (d.i / n + L.turn + L.drift) * 6.283185, x = Math.cos(at) * round, z = Math.sin(at) * round;
        ease(d, 'turn', 'turnV', L.turn, 26 - 15 * stepUp(0, 0.6, y), dt);
        const own = (d.i / n + d.turn + L.drift) * 6.283185;
        d.hx = Math.cos(own) * round - x; d.hz = Math.sin(own) * round - z;

        // the neck and the tail
        if (!d.held && was <= 0 && y > 0 && vy > 0) { d.held = true; d.slip = d.tail - 0.34 * y; d.slipTop = d.top - 0.34 * y; }
        if (d.held && y <= 0) d.held = false;
        if (d.held) {
            const waist = 0.34 * y, part = Math.min(0.95 * tall, Math.max(0.42, 0.9 * d.goal));
            d.part += (part - d.part) * (1 - Math.exp(-dt / 0.06));
            d.slip *= Math.exp(-dt / 0.03); d.slipTop *= Math.exp(-dt / 0.03);
            d.tailV = (waist + d.slip - d.tail) / dt; d.tail = waist + d.slip;
            d.topV = 0.34 * vy; d.top = waist + d.slipTop;
            d.neck = R * (0.05 + 0.62 * Math.pow(1 - Math.min(1, y / d.part), 0.9) + 0.33 * (1 - stepUp(1.2 * R, 4 * R, y))); d.end = 0.25;
            d.tx = d.sx = 0.3 * d.hx; d.tz = d.sz = 0.3 * d.hz;
            if (y >= d.part) {
                // it parts, and leaves a small drop hanging where it was thinnest
                d.held = false; d.wobbleV += 9; d.topV = 0.2 * vy;
                bead(L, x + d.tx, waist + 0.03, z + d.tz, 0, 0.42 * vy, 0, 0.22 * R, d.i / n);
            }
        }
        if (!d.held) {
            d.neck = 0;
            const loose = 6.8 + 8 * stepUp(-0.8, 0.8, vy), quick = loose + (24 - loose) * stepUp(-0.02, R, -y);       // up it catches up soon, down it trails, and in the ring it is gone
            for (let k = 0; k < 4; k++) {
                const h = dt / 4;
                d.tailV += (quick * quick * (y - d.tail) - 1.04 * quick * d.tailV) * h; d.tail += d.tailV * h;
                d.topV -= (12 + 2.5 * d.topV) * h; d.top += d.topV * h;
                if (d.top < 0) { d.top = 0; d.topV = 0; }
            }
            d.end += (1 - d.end) * (1 - Math.exp(-dt / 0.09));
            const k = 1 - Math.exp(-dt / 0.06), g = Math.exp(-dt / 0.12);
            d.tx += (d.hx - d.tx) * k; d.tz += (d.hz - d.tz) * k; d.sx *= g; d.sz *= g;
        }
        // it quivers; with its tail drawn in it wants to be flat, so it is squashed at the top and springs back as it falls
        const flat = d.held ? 0 : 0.6 * Math.exp(-Math.pow((y - d.tail) / (2.4 * R), 2)) * stepUp(0, 3 * R, y);
        for (let k = 0; k < 4; k++) { const h = dt / 4; d.wobbleV += (400 * (flat - d.wobble) - 7 * d.wobbleV) * h; d.wobble += d.wobbleV * h; }

        // what falls into the ring swells it, what leaves takes that along
        const sunk = stepUp(-R, R, -y);
        if (sunk !== d.sunk) ringPush(L.ring, d.i / n, (sunk - d.sunk) * 0.034, 0.11);
        d.sunk = sunk;
        d.size += (d.next - d.size) * sunk * (1 - Math.exp(-dt / 0.03));
        if (was > 0.6 * R && y <= 0.6 * R && vy < -0.4) {
            const hard = Math.min(1.2, -vy / 4);
            ringPush(L.ringV, d.i / n, 0.55 * hard, 0.10);
            floorWave(L, x, z, 0.04, 1.0, 0.55, 0.65 * hard, d.i / n, 0.035);
            const some = v => (d.seed * v[0] + v[1]) % 1;
            for (let k = 0, m = 2 + Math.round(3 * hard); k < m; k++) {
                const a = 6.2832 * (d.seed + k / m), out = 0.25 + 0.35 * some([7, k * 0.37]);
                bead(L, x + Math.cos(a) * R, 0.05, z + Math.sin(a) * R, Math.cos(a) * out, (1.0 + 1.1 * some([3, k * 0.61])) * hard, Math.sin(a) * out, R * (0.10 + 0.12 * some([5, k * 0.43])), d.i / n);
            }
            d.seed = (d.seed + 0.37) % 1;
            d.next = 0.84 + 0.34 * d.seed;
            L.landed.push({ x, z, hard, turn: d.i / n });
        }
    }

    // the ring: every place is pulled towards its neighbours and back to level, so a swell runs off both ways
    const N = LIQUID.CELLS, f = L.ring, v = L.ringV, speed = 1.5 * N / 6.2832, steps = Math.max(1, Math.ceil(speed * dt / 0.8)), h = dt / steps, keep = Math.exp(-2.6 * h);
    for (let s = 0; s < steps; s++) {
        const pull = f.map((a, k) => f[(k + 1) % N] + f[(k + N - 1) % N] - 2 * a);
        for (let k = 0; k < N; k++) { v[k] = (v[k] + (speed * speed * pull[k] - 14 * f[k]) * h) * keep; f[k] += v[k] * h + 0.06 * pull[k]; }
    }
    for (let k = 0; k < N; k++) {
        const x = 255 * Math.min(0.999, Math.max(0.03, (LIQUID.LEVEL + f[k]) / LIQUID.TALL));
        L.bytes[k * 4] = Math.floor(x); L.bytes[k * 4 + 1] = Math.round((x % 1) * 255); L.bytes[k * 4 + 3] = 255;
    }
    for (const w of L.waves) { w.age += dt; w.r += w.speed * dt; }
    L.waves = L.waves.filter(w => w.age < w.life);
    for (const b of L.beads) { b.age += dt; b.vy -= 6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
    L.beads = L.beads.filter(b => b.y > 0);
}

// ---- how it is drawn

const liquidVertexSource = `
    precision highp float;
    attribute vec2 aPosition;
    varying vec2 vP;
    uniform vec4 area;              // the part of the plane through the middle of the ring that is drawn: left, bottom, right, top
    uniform vec4 frame;             // where that plane is on the screen: the middle of the ring, and how far one radius goes across and up
    void main () {
        vP = mix(area.xy, area.zw, aPosition * 0.5 + 0.5);
        gl_Position = vec4(frame.xy + vP * frame.zw, 0.0, 1.0);
    }
`;
const liquidCommonSource = `
    precision highp float;
    precision highp sampler2D;
    varying vec2 vP;
    uniform sampler2D uRing;        // the ring's height round it: r + g / 255, 1 standing for LIQUID.TALL
    uniform vec4 eye;               // the camera: sine and cosine of how far it looks down, how far off it is; one pixel
    uniform vec4 ink;               // the palette: its first hue, how much of the wheel it covers, saturation; how much of everything shows
    uniform vec4 rim;               // the ring: radius, half its width, how much light it gives, how far it has turned

    vec3 hue (float h) {
        vec3 c = clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        return mix(vec3(1.0), mix(c, vec3(1.0), 0.10 + 0.16 * c.b * (1.0 - c.g)), ink.z);          // blue is a dark colour: evened out a little
    }
    // the colour of a place on the ring: once round the wheel, or out to the end of a smaller palette and back
    vec3 pigment (float turn) { return hue(ink.x + (ink.y < 0.99 ? abs(fract(turn) * 2.0 - 1.0) - 0.5 : turn) * ink.y); }
    // half a step of an 8-bit screen, this way or that: or a faint light would show its steps
    float grain () { return (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; }
    void ray (out vec3 from, out vec3 way) {
        from = eye.z * vec3(0.0, eye.x, eye.y);
        way = normalize(vec3(vP.x, vP.y * eye.y - eye.z * eye.x, -vP.y * eye.x - eye.z * eye.y));
    }
    float lamp (vec2 q, vec2 size) {
        q = abs(q) - size;
        return smoothstep(0.12, -0.05, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
    }
    // What the liquid mirrors: a dark studio with a long lamp overhead, a tall one to the left that draws a line of light down
    // every column, and a pale light behind that edges everything.
    vec3 studio (vec3 r) {
        vec3 c = 0.5 * mix(vec3(0.02, 0.022, 0.03), vec3(0.42, 0.47, 0.58), smoothstep(-0.4, 1.0, r.y * 0.6 + r.z * 0.5));
        c += vec3(10.0, 9.9, 9.8) * lamp(r.xz / max(r.y, 0.1) - vec2(-0.10, 0.30), vec2(0.50, 0.10)) * smoothstep(0.3, 0.5, r.y);
        c += vec3(8.0, 7.9, 7.8) * lamp(vec2(atan(r.x, r.z) + 0.95, r.y - 0.02), vec2(0.07, 0.50));
        c += vec3(0.9, 0.95, 1.1) * smoothstep(0.5, 0.95, -r.z) * (0.3 + 0.7 * smoothstep(-0.3, 0.5, r.y));
        return c;
    }
`;

// The floor: a black mirror that shows the ring's light on both sides of it and the rings that run over it.
const liquidFloorSource = liquidCommonSource + `
    uniform vec4 wave[${LIQUID.WAVES}];     // x and z of its middle, how far it has come, how strong it is
    uniform vec4 look[${LIQUID.WAVES}];     // the turn that colours it (below 0: each part has the colour of the ring there); how wide it is
    uniform int waves;
    void main () {
        vec3 from, way; ray(from, way);
        if (way.y > -0.01) discard;
        vec3 f = from - way * (from.y / way.y);
        float far = length(f.xz), d = abs(far - rim.x);
        vec3 tint = pigment(atan(f.z, f.x) / 6.2831853 - rim.w);
        vec3 c = tint * rim.z * (0.22 * exp(-d * d * 22.0) + 0.10 * exp(-d * 3.0));
        for (int i = 0; i < ${LIQUID.WAVES}; i++) {
            if (i >= waves) break;
            vec2 w = f.xz - wave[i].xy;
            float r = length(w), x = (r - wave[i].z) / look[i].y;
            if (abs(x) > 3.0) continue;
            float crest = max(exp(-x * x) - 0.45 * exp(-(x + 1.5) * (x + 1.5) * 1.3), 0.0);
            vec3 own = look[i].x < 0.0 ? tint : pigment(look[i].x);
            c += mix(own, vec3(1.0), 0.25 * crest) * crest * wave[i].w * (0.55 + 0.45 * w.y / max(r, 1e-3));      // brighter on the near side
        }
        gl_FragColor = vec4(c * smoothstep(3.4, 1.2, far) * ink.w + grain(), 0.0);
    }
`;

// A drop and its share of the ring. The surface is where map() is 0: the distance to the nearest of the parts it is made of,
// melted into each other where they come close (smin).
const liquidDropSource = liquidCommonSource + `
    uniform vec4 spot;              // the drop's place in the ring: x and z, its turn, half its share of the ring (radians)
    uniform vec4 body;              // heights over the floor: head, tail, top of the stump; how thick the neck between them is (0: it has parted)
    uniform vec4 form;              // radius of the head; how flat it is (below 0: how tall); how round the loose end is; how much it glows
    uniform vec4 lean;              // how far from its place in the ring the head is (x, z), and the tail
    uniform vec4 tip;               // the same for the top of the stump; how much it glints; which way it is squashed askew
    uniform vec4 skin;              // CHROME and OIL (see SURFACES): how much it is a metal, how much an oil film, how much of its colour it keeps

    const float LOW = ${LIQUID.TALL.toFixed(2)};       // the ring stands no higher

    float smin (float a, float b, float k) {
        float h = max(k - abs(a - b), 0.0) / k;
        return min(a, b) - h * h * k * 0.25;
    }
    // A horn, round about the axis q.y: r0 thick at 0, r1 at L, with round ends. bend 0: a cone; 1: slender like a trumpet.
    float horn (vec2 q, float r0, float r1, float L, float bend) {
        float b = (r0 - r1) / L;
        if (abs(b) > 0.98) return b > 0.0 ? length(q) - r0 : length(q - vec2(0.0, L)) - r1;         // the small end is inside the big one
        float a = sqrt(1.0 - b * b), k = dot(q, vec2(-b, a));
        float cone = k < 0.0 ? length(q) - r0 : k > a * L ? length(q - vec2(0.0, L)) - r1 : dot(q, vec2(a, b)) - r0;
        if (bend <= 0.0 || q.y < 0.0) return cone;
        float v = clamp(1.0 - q.y / L, 0.0, 1.0), slope = 2.0 * (r0 - r1) * v / L;
        float thin = q.y > L ? length(q - vec2(0.0, L)) - r1 : (q.x - r1 - (r0 - r1) * v * v) / sqrt(1.0 + slope * slope);
        return mix(cone, thin, bend);
    }
    float lens (vec2 q, vec2 r) {
        float k0 = length(q / r), k1 = length(q / (r * r));
        return k0 * (k0 - 1.0) / max(k1, 1e-4);
    }
    // how high the ring stands at a turn: a smooth curve through its cells (a cubic B-spline, in two reads)
    float ringHeight (float turn) {
        float x = turn * ${LIQUID.CELLS}.0 - 0.5, i = floor(x), f = x - i, g = 1.0 - f;
        float b1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, b3 = f * f * f / 6.0, a = g * g * g / 6.0 + b1;
        vec2 h = texture2D(uRing, vec2((i - 0.5 + b1 / a) / ${LIQUID.CELLS}.0, 0.5)).xy * a
               + texture2D(uRing, vec2((i + 1.5 + b3 / (1.0 - a)) / ${LIQUID.CELLS}.0, 0.5)).xy * (1.0 - a);
        return (h.x + h.y / 255.0) * LOW;
    }
    // how far round the ring from the drop's place a point is, in turns
    float turnAt (vec3 p) {
        vec2 w = p.xz + spot.xy;
        float s = (p.z * spot.x - p.x * spot.y) / (length(w) * length(spot.xy));
        return (s + s * s * s / 6.0) / 6.2831853;
    }
    // the drop: a head, and what it draws after it
    float drop (vec3 p) {
        float R = form.x;
        vec3 h = p - vec3(lean.x, body.x, lean.y), d = vec3(lean.z - lean.x, body.y - body.x, lean.w - lean.y);
        float L = max(length(d), 1e-3);
        d /= L;
        float up = dot(h, d), thin = smoothstep(0.0, 7.0 * R, L), held = step(1e-5, body.w);
        // drawn out, it is slim and long: there is no more liquid in it than before
        vec3 way = normalize(mix(vec3(0.45 * cos(tip.w), 0.89, 0.45 * sin(tip.w)) * (d.y < 0.0 ? -1.0 : 1.0), d, smoothstep(0.5 * R, 3.0 * R, L)));
        // flat (which it cannot be with a tail) or tall, it has round ends
        float along = dot(h, way), squash = max(form.y, 0.0) * (1.0 - smoothstep(R, 3.5 * R, L)), wide = squash + min(form.y, 0.0), lip = 0.35 * R * abs(wide);
        float head = lens(vec2(length(h - way * along), along), R * vec2((1.0 + 0.7 * wide) * mix(1.0, 0.62, thin), (1.0 - 0.8 * wide) * mix(1.0, 1.30, thin)) - lip) - lip;
        float end = mix(R * mix(0.60, 0.07, smoothstep(0.0, 6.0 * R, L)) * form.z * (1.0 - 0.8 * squash), body.w, held);
        return smin(head, horn(vec2(length(h - d * up), up), R * mix(0.92, 0.56, thin) * (1.0 - 0.8 * squash), end, L, smoothstep(1.5 * R, 5.0 * R, L) * mix(0.50, 0.25, held)), R * 0.5);
    }
    // the ring, and the stump a drop was drawn out of
    float pool (vec3 p) {
        float R = form.x, rise = ringHeight(spot.z + turnAt(p));
        float g = lens(vec2(length(p.xz + spot.xy) - rim.x, p.y), vec2(rim.y + 0.4 * max(rise - rim.y, 0.0), rise));
        if (body.z > 0.004) {
            float held = step(1e-5, body.w), low = smoothstep(0.0, 3.0 * R, body.z);
            vec2 q = vec2(length(p.xz - tip.xy * clamp(p.y / body.z, 0.0, 1.0)), p.y);
            g = smin(g, horn(q, R * mix(0.90, 0.72, low), mix(R * 0.09, body.w, held), body.z, 0.9 * low), R * 0.9);
        }
        return g;
    }
    float map (vec3 p) { return smin(drop(p), pool(p), form.x * mix(0.6, 0.12, smoothstep(1.0, 4.0, p.y / form.x))); }
    vec3 normalAt (vec3 p, float e) {
        vec2 k = vec2(1.0, -1.0);
        return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
    }
    // What the eye sees at a point: light that went in, was dyed on its way through and comes out at the edges, and the studio on the skin.
    // edge: how much of the light along the edges.
    vec3 gel (vec3 p, vec3 n, vec3 v, float edge) {
        float R = form.x, ndv = max(dot(n, v), 0.0), turn = turnAt(p);
        float own = clamp(0.5 + (pool(p) - drop(p)) / R, 0.0, 1.0);             // 1 on the drop, 0 on the ring
        float lit = form.w * mix(1.0 - smoothstep(0.0, 0.9, abs(turn) * 6.2831853 / spot.w), 1.0, own);
        vec3 tint = pigment(spot.z + mix(turn, 0.0, own) + 0.045 * n.x + 0.04 * n.y + 0.09 * min(p.y, 1.0));
        float deep = rim.y * 1.4, thick = clamp(-map(p - n * deep) / deep, 0.0, 1.0);
        vec3 r = reflect(-v, n);
        if (skin.x + skin.y > 0.0) {
            vec3 film = 0.5 + 0.5 * cos(6.2831853 * (0.9 * thick + 0.8 * p.y + 0.2 + 1.4 * (1.0 - ndv) + vec3(0.0, 0.33, 0.67)));
            vec3 m = film * (0.25 + 1.5 * smoothstep(-0.4, 1.0, r.y * 0.6 + r.z * 0.5) * 0.45) * skin.y;
            m += (studio(r) * 1.1 + tint * 0.5 * smoothstep(0.1, -0.9, r.y)) * mix(mix(0.06, 0.9, skin.x), 1.0, pow(1.0 - ndv, 5.0)) * (1.0 + tip.z);
            return 1.0 - exp(-m * mix(vec3(1.0), tint * 1.25, skin.z) - tint * lit);
        }
        vec3 pale = mix(tint, vec3(1.0), 0.18), dark = tint * tint * 0.42;
        vec3 c = mix(pale, dark, 0.15 + 0.85 * thick * ndv) + pale * pow(1.0 - ndv, 2.6) * edge;
        c += tint * pow(max(dot(n, vec3(0.307, -0.799, 0.512)), 0.0), 2.5) * 1.3 * (0.3 + 0.7 * thick);        // gathered on the side away from the lamp
        c *= 0.62 + 0.38 * n.y;
        c += tint * (0.55 * exp(-p.y / 0.022) + lit);                           // it lights the floor, and the floor lights it
        c += studio(r) * (0.05 + 0.95 * edge * pow(1.0 - ndv, 5.0)) * (1.0 + tip.z + lit);
        return 1.0 - exp(-c * 1.3);
    }
    // A ray passes the upright plane through the drop's place at s, and moves on by 'go' for each step in depth.
    // How far from the drop it passes, about: for its glow.
    float beside (vec2 s, vec2 go) {
        vec2 h = vec2(lean.x, body.x) - go * lean.y, d = vec2(lean.z, body.y) - go * lean.w - h, w = s - h;
        float u = clamp(dot(w, d) / max(dot(d, d), 1e-5), 0.0, 1.0);
        return length(w - d * u) - form.x * mix(0.9, 0.3, u * smoothstep(0.0, 8.0 * form.x, length(d)));
    }
    // Whether it can meet the drop or its stump, or the ring only.
    bool byDrop (vec2 s, vec2 go) {
        float m = form.x * 1.9;
        vec2 a = s + go * min(min(lean.y, lean.w), min(tip.y, 0.0)), b = s + go * max(max(lean.y, lean.w), max(tip.y, 0.0));
        return max(a.x, b.x) > min(min(lean.x, lean.z), min(tip.x, 0.0)) - m && min(a.x, b.x) < max(max(lean.x, lean.z), max(tip.x, 0.0)) + m
            && min(a.y, b.y) < max(max(body.x, body.y), body.z) + m;
    }
    // How much of what is at p this drop has to draw: itself and its share of the ring, which fades into the next one's.
    float mine (vec3 p, float soft) { return drop(p) < pool(p) ? 1.0 : clamp(0.5 + (spot.w - abs(turnAt(p)) * 6.2831853) / soft, 0.0, 1.0); }

    void main () {
        vec3 from, way; ray(from, way);
        vec3 o = from - vec3(spot.x, 0.0, spot.y);
        float R = form.x, px = eye.w, axis = -o.z / way.z, ground = -o.y / way.y;
        float reach = max(spot.w * rim.x, R * 1.5 + max(abs(lean.y), abs(lean.w))) * 1.05 + rim.y;
        vec2 s = o.xy + way.xy * axis, go = way.xy / way.z;
        vec3 c = vec3(0.0); float a = 0.0;
        float t = axis - reach, end = min(axis + reach, ground);
        bool near = byDrop(s, go);
        if (!near) t = max(t, (LOW - o.y) / way.y);
        if (t < end) {
            float least = 1e3, best = t;
            for (int i = 0; i < 44; i++) {
                float m = near ? map(o + way * t) : pool(o + way * t);
                if (m < least) { least = m; best = t; }
                if (m < px * 0.25) break;
                t += max(m * 0.85, px * 0.3);
                if (t > end) break;
            }
            a = least < px * 0.25 ? 1.0 : clamp(0.7 - least / px * 0.7, 0.0, 1.0);
            vec3 p = o + way * best;
            if (a > 0.0 && mine(p, ink.w < 0.999 ? 1e-5 : 0.008) == 0.0) a = 0.0;           // (while it fades, the hair of overlap would show)
            if (a > 0.0) c = gel(p, normalAt(p, max(px * 0.8, R * 0.03)), -way, 1.0);
        }
        float glow = max(1.0 - max(beside(s, go), 0.0) / (R * 2.1), 0.0);
        vec3 light = pigment(spot.z + 0.05) * glow * glow * glow * (0.13 + 0.45 * form.w) * smoothstep(0.0, R * 1.5, max(body.x, body.y));
        // and once more, upside down in the floor
        if (a < 1.0 && way.y < 0.0) {
            vec3 f = o + way * ground, back = vec3(way.x, -way.y, way.z);
            float over = -f.z / back.z, r = max(0.0, over - reach), last = over + reach;
            bool near = byDrop(f.xy + back.xy * over, back.xy / back.z);
            if (!near) last = min(last, LOW / back.y);
            if (r < last) {
                float least = 1e3, best = r;
                for (int i = 0; i < 24; i++) {
                    float m = near ? map(f + back * r) : pool(f + back * r);
                    if (m < least) { least = m; best = r; }
                    if (m < px * 0.6) break;
                    r += max(m * 0.9, px * 0.8);
                    if (r > last) break;
                }
                vec3 q = f + back * best;
                float cover = least < px * 0.6 ? 1.0 : clamp(1.0 - least / (px * (1.2 + 16.0 * q.y)), 0.0, 1.0);
                if (cover > 0.0) cover *= mine(q, 0.02);
                if (cover > 0.0) light += gel(q, normalAt(q, R * 0.10), -back, 0.35) * cover * 0.42 * exp(-q.y * 1.7);
            }
        }
        gl_FragColor = vec4(c * a + (light + grain() * step(0.001, glow)) * (1.0 - a), a) * ink.w;
    }
`;

// A drop of spray: a small ball, drawn out a little the way it flies.
const liquidBeadSource = liquidCommonSource + `
    uniform vec4 ball;              // its middle in the picture, its radius, its turn
    uniform vec4 fly;               // how far it is drawn out, and which way; how much of it shows; how much it glints
    void main () {
        float L = length(fly.xy);
        vec2 d = L > 1e-4 ? fly.xy / L : vec2(0.0, 1.0), q = vP - ball.xy;
        float k = clamp(dot(q, d), -L, 0.0), r = ball.z * (L > 1e-4 ? mix(1.0, 0.7, -k / L) : 1.0);
        q -= d * k;
        float off = length(q) - r, a = clamp(0.5 - off / eye.w, 0.0, 1.0);
        vec3 tint = pigment(ball.w), n = vec3(q / r, 0.0);
        n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.0));
        vec3 c = mix(tint * tint * 0.6, mix(tint, vec3(1.0), 0.35), 0.35 + 0.65 * pow(1.0 - n.z, 1.5)) * (0.75 + 0.25 * n.y);
        c += tint * 0.8 * pow(max(dot(n, vec3(0.307, -0.799, 0.512)), 0.0), 2.5);
        c += vec3(1.6 + 2.0 * fly.w) * smoothstep(0.86, 0.96, dot(n, vec3(-0.398, 0.618, 0.678)));
        vec3 light = tint * exp(-max(off, 0.0) / (ball.z * 0.8)) * 0.16;
        gl_FragColor = vec4((1.0 - exp(-c * 1.3)) * a + light * (1.0 - a), a) * ink.w * fly.z;
    }
`;

// Its three programs. They take a moment to compile, so they are asked for when a ring is first made and used once they are
// there (see programsReady).
const liquidPrograms = { floor: null, drop: null, bead: null, state: 'none' };      // none, asked, ready, failed
function liquidReady () {
    return programsReady(liquidPrograms, liquidVertexSource, { floor: liquidFloorSource, drop: liquidDropSource, bead: liquidBeadSource });
}

const liquidWaveData = new Float32Array(LIQUID.WAVES * 4), liquidWaveLook = new Float32Array(LIQUID.WAVES * 4);

function liquidDraw (L, target) {
    const { look, view } = L, { size, unit } = look, n = LIQUID.DROPS;
    const width = target == null ? gl.drawingBufferWidth : target.width, height = target == null ? gl.drawingBufferHeight : target.height;
    // its picture on the screen: all of it, or a part of it, which may be a mirror image (see SURROUND)
    const v = view || { x0: 0, y0: 0, w: 1, h: 1 }, tall = unit * v.h, across = unit / look.aspect * v.w;
    const frame = [2 * (v.x0 + v.w * (v.fx ? 1 - look.x : look.x)) - 1, 2 * (v.y0 + v.h * (v.fy ? 1 - look.y : look.y)) - 1, (v.fx ? -2 : 2) * across, (v.fy ? -2 : 2) * tall];
    const spin = L.turn + L.drift, round = (1 + 0.35 * L.pump) * (1 - 0.48 * (gathering ? gathering.hold : 0)), surface = SURFACES[config.MATERIAL] ? config.MATERIAL : 'DEFAULT';
    const see = (x, y, z) => liquidSee(look, x, y, z);

    gl.activeTexture(gl.TEXTURE0);
    if (!L.texture) {
        L.texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, L.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, L.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LIQUID.CELLS, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, L.bytes);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);
    if (v.clip) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.round(v.x0 * width), Math.round(v.y0 * height), Math.round(v.w * width), Math.round(v.h * height));
    }
    const use = kind => {
        const { program, uniforms: u } = liquidPrograms[kind];
        gl.useProgram(program);
        gl.uniform1i(u.uRing, 0);
        gl.uniform4f(u.frame, frame[0], frame[1], frame[2], frame[3]);
        gl.uniform4f(u.eye, Math.sin(look.pitch), Math.cos(look.pitch), LIQUID.EYE, 1 / (tall * height));
        gl.uniform4f(u.ink, L.ink[0], L.ink[1], L.ink[2], L.show);
        gl.uniform4f(u.rim, round, LIQUID.RIM, 0.5 + 0.8 * L.flash, spin);
        return u;
    };

    let u = use('floor');
    const over = Math.max(look.x, 1 - look.x) * look.aspect / unit;
    gl.uniform4f(u.area, -over, see(0, 0, 2.6)[1], over, see(0, 0, -3.2)[1]);
    L.waves.forEach((w, i) => {
        const left = 1 - w.age / w.life;
        liquidWaveData.set([w.x, w.z, w.r, w.strong * left * left], i * 4);
        liquidWaveLook.set([w.turn, w.wide * (1 + 1.2 * w.age), 0, 0], i * 4);
    });
    gl.uniform4fv(u['wave[0]'], liquidWaveData);
    gl.uniform4fv(u['look[0]'], liquidWaveLook);
    gl.uniform1i(u.waves, L.waves.length);
    blit(target);

    u = use('drop');
    gl.uniform4f(u.skin, surface === 'CHROME' ? 1 : 0, surface === 'OIL' ? 1 : 0, config.MATERIAL_TINT, 0);
    const share = Math.PI / n, order = L.drops.map(d => ({ d, a: (d.i / n + spin) * 6.283185 })).sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
    for (const { d, a } of order) {
        // the part of the picture it can be in: the drop and its share of the ring, upright and mirrored
        const R = size * d.size, x = Math.cos(a) * round, z = Math.sin(a) * round, top = Math.max(d.y, d.tail, d.top, 0) + 3.1 * R, wide = 3.1 * R;
        let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
        const cover = p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); };
        for (const px of [Math.min(0, d.hx, d.tx) - wide, Math.max(0, d.hx, d.tx) + wide]) for (const py of [-top, top]) for (const pz of [Math.min(0, d.hz, d.tz) - R, Math.max(0, d.hz, d.tz) + R]) cover(see(x + px, py, z + pz));
        for (const da of [-share, 0, share]) for (const dr of [-0.12, 0.12]) for (const py of [-0.2, 0.2]) cover(see(Math.cos(a + da) * (round + dr), py, Math.sin(a + da) * (round + dr)));
        gl.uniform4f(u.area, x0, y0, x1, y1);
        gl.uniform4f(u.spot, x, z, d.i / n, share);
        gl.uniform4f(u.body, d.y, d.tail, d.top, d.neck);
        gl.uniform4f(u.form, R, 0.55 * Math.tanh(d.wobble / 0.55), d.end, 0.03 + 0.10 * L.flash + 0.55 * d.light);
        gl.uniform4f(u.lean, d.hx, d.hz, d.tx, d.tz);
        gl.uniform4f(u.tip, d.sx, d.sz, 1.5 * L.glint * d.seed, 6.283185 * d.seed);
        blit(target);
    }

    u = use('bead');
    for (const b of L.beads) {
        const [x, y, near] = see(b.x, b.y, b.z), r = b.r * near, fx = 0.014 * b.vx * near, fy = 0.014 * b.vy * near * Math.cos(look.pitch), m = 3 * r + Math.hypot(fx, fy);
        gl.uniform4f(u.area, x - m, y - m, x + m, y + m);
        gl.uniform4f(u.ball, x, y, r, b.turn);
        gl.uniform4f(u.fly, fx, fy, Math.min(1, b.age / 0.05), L.glint);
        blit(target);
    }
    if (v.clip) gl.disable(gl.SCISSOR_TEST);
}

// All that are on the screen, over the picture of the fluid.
function drawLiquids (target) {
    if (!liquids.some(L => L.show > 0.004) || !liquidReady()) return;
    drawAtPace(liquidPace, target, to => { for (const L of liquids) if (L.show > 0.004) liquidDraw(L, to); });
}
const liquidPace = newPace();
function liquidWatch (dt) { if (liquidPrograms.state === 'ready') paceWatch(liquidPace, dt); }

// Once a frame, after the modes have played: a ring whose mode has been left sinks back and is gone in half a second.
const LIQUID_REST = { rest: 0, lift: 0, notes: 0, busy: 1, kick: 0, snare: 0, hat: 0, drop: false, tones: null };
function liquidTend (dt) {
    dt = Math.max(dt, 1e-3);
    for (let i = liquids.length - 1; i >= 0; i--) {
        const L = liquids[i];
        if (!L.fed) {
            L.show -= dt / 0.5;
            L.clock.at += dt / L.clock.beat;
            liquidMove(L, dt, LIQUID_REST);
            if (L.show <= 0) {
                if (L.texture) gl.deleteTexture(L.texture);
                L.texture = null;
                liquids.splice(i, 1);
            }
        }
        L.fed = false;
    }
}

// ============================================================
// LANDSCAPE — ink mountains on paper (RIGS.SHANSHUI), raised by the music.
//
// Nine ranges stand one behind the other, the nearest dark and the farthest next to nothing, each
// with its foot in the mist. A mountain is drawn up out of its range the way a liquid is: a smooth
// swell that shoots up, swings past its height and settles, and as it comes to rest its outline turns
// to rock. It stands for a few bars and sinks back. All of them are springs, and what raises one
// sends a wave along the ranges that heaves the others as it runs past.
//
// The mist is the fluid: the rig lets it rise in the valleys, and what moves the mountains stirs it.
//
// The heights are worked out here once a frame, a row of a small texture for each range (landRows).
// The picture is then one pass over the screen (landSource): a pixel shows the nearest range that
// reaches up to it, so it is painted once however many there are.
//
// The rock is modelled the way a painter does it (see landStrokes): every form of mountain has ridges and
// faces, and from these come its washes and its strokes, laid out once. They are drawn onto a sheet of
// their own (strokesDraw) before that pass, which takes them from there.
//
// Lengths are in heights of the picture; x runs from 0 to 1 across it.
// ============================================================
const LAND = {
    RANGES: 9,
    COLUMNS: 512,           // places across the picture the height of a range is kept at
    TALLEST: 2,             // the highest it can be there, in units of landTall()
    SHORE: 0.26,            // how high the lake stands with MIRROR,
    ABOVE: 0.72,            // and how much the land is drawn together above it
    HILLS: 9,               // mountains in a range, at most
    OUTLINE: 128,           // places from one end of a mountain's outline to the other
    BRUSH: 512,             // size of the texture its washes and the hairs of the brush are taken from
    GEESE: 7,               // wild geese in a skein, at most
};
// Where a range stands. t: how far off it is, 0 the nearest, 1 the farthest (below 0: one we are just walking past).
const landFoot = t => -0.06 + 1.1 * (1 - 1 / (1 + 1.5 * t)) - (t < 0 ? 43 * t * t : 0);      // how high up the picture its foot is
const landTall = t => 0.46 - 0.29 * t;                          // how high a mountain of height 1 is
const landZoom = t => 1.35 - 0.35 * t;                          // how much larger everything is than in the farthest

// The lie of the land where no mountain stands: low ridges, the same again after 1024 places.
let landLow = null;
// The forms a mountain can have: broad ones with shoulders, and groups of steep pillars. line: its outline, 0 at both ends and 1 at
// the summit; at: the same as a function of -1 to 1; build, seed: for its brushwork (see landStrokes, strokeSet).
let landPeaks = null, landPillars = null;
// And the low ground, all of landLow as one form.
let landPlain = null;
function landForms () { if (!landLow) withSeed(20260101, makeLandForms); }        // (the same on every visit)
function makeLandForms () {
    landLow = new Float32Array(1025);
    let most = 0;
    for (let cells = 4, a = 1; cells <= 256; cells *= 2, a *= 0.48) {
        const v = Float32Array.from({ length: cells }, Math.random);
        for (let k = 0; k < 1024; k++) {
            const x = k * cells / 1024, i = Math.floor(x), f = x - i, h = v[i] + (v[(i + 1) % cells] - v[i]) * f * f * (3 - 2 * f);
            landLow[k] += a * (cells < 32 ? 1 - Math.abs(2 * h - 1) : h);
        }
    }
    for (let k = 0; k < 1024; k++) most = Math.max(most, landLow[k]);
    for (let k = 0; k < 1024; k++) landLow[k] /= most;
    landLow[1024] = landLow[0];

    const n = LAND.OUTLINE;
    const outline = (tops, steep, rough) => {
        const h = new Float32Array(n + 2), from = Math.random();
        let most = 0;
        for (let k = 0; k <= n; k++) {
            const u = 2 * k / n - 1;
            let sum = 0;
            for (const p of tops) sum += Math.pow(p.high / (1 + Math.pow(Math.abs((u - p.at) / p.wide), steep)), 5);
            h[k] = Math.pow(sum, 0.2) * (1 + rough * (landLowAt(from + 0.45 * u) + 0.5 * landLowAt(from + 1.7 * u) - 0.75)) * stepUp(1, 0.72, Math.abs(u));
            most = Math.max(most, h[k]);
        }
        return h.map(v => v / most);
    };
    const form = (line, build, k) => ({ line, build, seed: 1000 * k, at: u => { const x = Math.min(n - 1e-3, Math.max(0, (1 + u) * 0.5 * n)), j = Math.floor(x); return line[j] + (line[j + 1] - line[j]) * (x - j); } });
    const some = (from, to) => from + (to - from) * Math.random();
    landPeaks = Array.from({ length: 14 }, (_, i) => {
        const at = some(-0.16, 0.16), tops = [{ at, high: 1, wide: some(0.20, 0.28) }], m = 3 + Math.floor(3 * Math.random());
        for (let k = 0; k < m; k++) {
            const out = some(0.16, 0.56);
            tops.push({ at: at + (k % 2 ? -out : out), high: 0.94 - 1.05 * out + some(-0.05, 0.10), wide: some(0.07, 0.17) });
        }
        return form(outline(tops, 1.75, 0.42), { high: 0.40, wide: 1.0 }, 1 + i);
    });
    landPillars = Array.from({ length: 10 }, (_, i) => {
        const m = 4 + Math.floor(3 * Math.random()), first = Math.floor(m * Math.random());
        return form(outline(Array.from({ length: m }, (_, k) => ({
            at: -0.60 + 1.20 * (k + some(0, 0.6)) / (m - 0.4), high: k === first ? 1 : some(0.55, 0.92), wide: some(0.08, 0.15),
        })), 2.8, 0.55), { high: 0.28, wide: 0.95, steep: true }, 101 + i);
    });

    landPlain = { build: { high: 0.15, wide: 0.5 / 0.55 / 0.15, open: true }, seed: 4711, at: u => landLowAt(0.5 + 0.5 * u) };
}
function landLowAt (x) { x = (x - Math.floor(x)) * 1024; const i = Math.floor(x); return landLow[i] + (landLow[i + 1] - landLow[i]) * (x - i); }

// ---- its brushwork
//
// A mountain is modelled the way a painter does it, and for that it has to be a mountain first, not only an outline: ridges come
// down from its summits towards us and fork, and from them the ground falls off to either side. Seen from the front and a little
// from above, with the light from the left, that says which faces are lit and which lie in the shade, where a fold stands in front
// of another, and which way the slope runs. Then it is painted: a wash over the shade; the side of a dry brush rubbed over that
// (ca); and the texture strokes (cun), which hang from the ridges in rows and run down the slope, close together in the shade,
// hardly any in the light, which stays paper.
// Every stroke is fixed to its mountain by the two places it goes between: when the mountain is drawn up they move apart, but
// none is stretched wider or bent out of shape.
//
// Everything here is in heights of the mountain: x across it (0 is its middle), v up it, d towards us.
const STROKE = { LINE: 0, HEMP: 1, AXE: 2, RUB: 3, NUMBERS: 13 };          // their kinds; how many numbers one takes
const LOOK = 0.42;          // how steeply we look down on it: what lies 1 nearer to us is seen so much lower

// The ridges that come down from an outline. at(x): how high it is, for x between -wide and wide; the rest as in landStrokes.
// Returns them as { path, level, strong }: the path in places [x, d, height], and how often it has forked off another.
function* landRidges (at, { high, wide, steep = false, open = false }, random) {
    const some = (a, b) => a + (b - a) * random(), R = Math.sqrt(0.4 / high), long = 2 * wide;
    // the summits: places that stand out from what is around them
    const N = Math.round(long * 64), line = Array.from({ length: N + 1 }, (_, k) => at(long * k / N - wide)), tops = [];
    for (let k = 1; k < N; k++) {
        if (line[k] < line[k - 1] || line[k] <= line[k + 1]) continue;
        let a = k, b = k, low = line[k], lower = line[k];
        while (a > 0 && line[a - 1] <= line[k]) low = Math.min(low, line[--a]);
        while (b < N && line[b + 1] <= line[k]) lower = Math.min(lower, line[++b]);
        if (line[k] - Math.max(a > 0 || open ? low : 0, b < N || open ? lower : 0) > 0.03 && line[k] > 0.15) tops.push([long * k / N - wide, line[k], 1]);
    }
    tops.sort((a, b) => b[1] - a[1]);
    // and more places in between, where it has none
    const starts = open ? tops : tops.slice(0, 5), most = open ? 2.4 * long : 7;
    for (let k = 0; k < 40 * most && starts.length < most; k++) {
        const x = some(-1, 1) * (open ? 1 : 0.88) * wide, y = at(x);
        if (y > 0.2 && starts.every(s => Math.abs(s[0] - x) > (open ? 0.2 : 0.24) * R)) starts.push([x, y, 0.7]);
    }

    const ridges = [], step = 0.025;
    // way: 0 is straight towards us; fall: how steeply it goes down; left: how long it may get
    const grow = (x, d, y, way, fall, left, level, strong) => {
        const path = [[x, d, y]];
        let a = way, turn = 0, next = some(0.10, 0.2) * R, side = random() < 0.5 ? -1 : 1, knoll = some(0, 6);
        while (y > 0.03 && left > 0 && d < 1.25) {
            turn = 0.86 * turn + some(-0.12, 0.12) / R; a += 0.55 * turn + 0.05 * (way - a);
            x += Math.sin(a) * step; d += Math.max(0.1, Math.cos(a)) * step; left -= step; knoll += 26 * step / R;
            y -= fall * step * (0.35 + 1.1 * y) * (1 + 0.6 * Math.sin(knoll));
            y = Math.min(y, at(x) + LOOK * d - 0.012);          // (it never hides the outline)
            path.push([x, d, y]);
            if (level < 2 && (next -= step) < 0 && y > 0.12) {
                side = -side; next = some(0.09, 0.19) * R;
                grow(x, d, y, a + side * some(0.75, 1.25), fall * some(1.2, 1.7), (level ? 0.5 : 1) * some(0.16, 0.42) * R, level + 1, strong * some(0.6, 0.9));
            }
        }
        ridges.push({ path, level, strong });
    };
    for (const [x, y, strong] of starts) {
        const fall = (steep ? 2.2 : open ? 0.55 : 0.62) * some(0.85, 1.15), side = random() < 0.5 ? -1 : 1;
        // those of a mountain spread out from its middle; on low ground they run off to one side, from a summit to both
        if (!open) grow(x, 0, y, 0.75 * x / wide + some(-0.3, 0.3), fall, 2, 0, strong);
        else for (const s of strong === 1 ? [side, -side] : [side]) grow(x, 0, y, s * some(0.75, 1.3), fall, 2.4, 0, strong);
        yield;
    }
    return ridges;
}

// A picture of `w` by `h` numbers made soft: the mean of what is no farther than r off, across and down.
function softened (picture, w, h, r) {
    const pass = (from, n, a, m, b) => {        // (n in a row, a apart; m rows, b apart)
        const out = new Float32Array(from.length);
        for (let j = 0; j < m; j++) {
            const at = i => from[j * b + Math.min(n - 1, Math.max(0, i)) * a];
            let sum = 0;
            for (let i = -r; i <= r; i++) sum += at(i);
            for (let i = 0; i < n; i++) { out[j * b + i * a] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
        }
        return out;
    };
    return pass(pass(picture, w, 1, h, w), h, w, w, 1);
}

// h: the outline, a function of -1 to 1; high: how high a mountain it is for, in heights of the picture, wide: half its width in
// heights of it; steep: a group of pillars; open: the low ground, which begins again where it ends.
// Returns { strokes, wash }: the strokes, STROKE.NUMBERS numbers each (see strokeVertexSource), those that can best be spared last;
// and the wash, a small picture { width, height, bytes }: how dark it is, across the mountain and from its outline down, and beside
// it how high the outline is there. It takes too long for one frame, so it pauses all the time (see strokesAhead).
function* landStrokes (h, { high, wide, steep = false, open = false }, random) {
    const some = (a, b) => a + (b - a) * random();
    const B = 0.4 / high, R = Math.sqrt(B);         // how large the brush is for it, and its folds
    // the grids: across it, to the front, up it (low ground is looked at somewhat past its ends, so that they fit together)
    const inside = Math.round(128 * wide / R), past = open ? 24 : 0, NX = inside + 2 * past, ND = 80, NV = 112, W = NX + 1, sx = 2 * wide / inside, sd = 1.25 / ND, reach = wide + past * sx;
    const at = x => open || Math.abs(x) < wide ? h(x / wide) : 0, line = Float32Array.from({ length: W }, (_, i) => at(i * sx - reach));
    const ridges = yield* landRidges(at, { high, wide, steep, open }, random);
    if (open) for (const { path, ...ridge } of ridges.slice()) for (const o of [-2 * wide, 2 * wide]) if (Math.abs(path[0][0] + o) < reach + 2.4) ridges.push({ ...ridge, path: path.map(([x, d, y]) => [x + o, d, y]) });
    yield;

    // ---- the ground
    // From the ridge it belongs to it falls off to either side, steeply at first. Which one that is, is passed on from place to place.
    const size = W * (ND + 1), px = [], pd = [], py = [], best = new Float32Array(size).fill(-9), whose = new Int32Array(size).fill(-1), gx = new Float32Array(size), gd = new Float32Array(size);
    const fall = Float32Array.from({ length: 130 }, (_, k) => { const r = k / 128, q = r * r / (r + 0.02 * R); return (steep ? 1.6 : 0.55) * q + (steep ? 0.5 : 0.32) * (1 - Math.exp(-q / (0.13 * R))); });
    // (nothing is quite straight; and where it goes on, only whole waves fit)
    const [f1, f2, f3] = [5.1 / R, 4.6 / R, 2.7].map(f => open ? Math.round(f * wide / Math.PI) * Math.PI / wide : f);
    for (let j = 0, k = 0; j <= ND; j++) {
        for (let i = 0; i <= NX; i++, k++) {
            const x = i * sx - reach, d = j * sd, a = f1 * x + 3.3 / R * d, b = 7.3 / R * d - f2 * x;
            gx[k] = x + 0.018 * R * Math.sin(a + 0.7 + 1.3 * Math.sin(b)); gd[k] = d + 0.018 * R * Math.sin(b + 2.2 + 1.3 * Math.sin(a + 4.1));
        }
        yield;
    }
    const ask = (k, p) => {
        const x = gx[k] - px[p], d = gd[k] - pd[p], r = 128 * Math.sqrt(x * x + d * d), n = r | 0;
        if (n > 128) return;
        const y = py[p] - fall[n] - (fall[n + 1] - fall[n]) * (r - n);
        if (y > best[k]) { best[k] = y; whose[k] = p; }
    };
    for (const { path } of ridges) {
        for (const [x, d, y] of path) {
            const i = Math.round((x + reach) / sx), j = Math.round(d / sd);
            if (i < -32 || i > NX + 32 || j > ND) continue;
            px.push(x); pd.push(d); py.push(y);
            ask(j * W + Math.min(NX, Math.max(0, i)), px.length - 1);
        }
        yield;
    }
    const pass = (k, n) => { const p = whose[n]; if (p >= 0 && p !== whose[k]) ask(k, p); };
    for (let turn = 0; turn < 2; turn++) {
        for (let j = 0, k = 0; j <= ND; j++) {
            for (let i = 0; i <= NX; i++, k++) { if (i) pass(k, k - 1); if (j) { pass(k, k - W); if (i) pass(k, k - W - 1); if (i < NX) pass(k, k - W + 1); } }
            yield;
        }
        for (let j = ND, k = size - 1; j >= 0; j--) {
            for (let i = NX; i >= 0; i--, k--) { if (i < NX) pass(k, k + 1); if (j < ND) { pass(k, k + W); if (i < NX) pass(k, k + W + 1); if (i) pass(k, k + W - 1); } }
            yield;
        }
    }
    // Between them it is what hangs down from the outline, which is lost the farther it comes to the front.
    const M = 40, L = W + 2 * M, lines = [Float32Array.from({ length: L }, (_, i) => at((i - M) * sx - reach))], ground = new Float32Array(size);
    for (let r = 1; r < 9; r++) lines.push(softened(lines[r - 1], L, 1, r));
    for (let j = 0, k = 0; j <= ND; j++) {
        const d = j * sd, l = lines[Math.min(8, Math.floor(d / 0.055 / R))], down = (steep ? 3 : open ? 1.9 : 1.35) * d * d / (d + 0.12);
        for (let i = 0; i <= NX; i++, k++) {
            const x = i * sx - reach, f = Math.min(L - 1.001, Math.max(0, M + (gx[k] + 0.5 * d * Math.sin(f3 * x + 1.9) + reach) / sx)), n = Math.floor(f);
            ground[k] = Math.max(-0.4, Math.min(Math.max(best[k], Math.min(line[i], l[n] + (l[n + 1] - l[n]) * (f - n)) - down), line[i] + LOOK * d - 0.004 * j));
        }
        yield;
    }
    const about = softened(ground, W, ND + 1, 3), height = (x, d) => {
        const f = Math.min(NX - 1e-3, Math.max(0, (x + reach) / sx)), g = Math.min(ND - 1e-3, Math.max(0, d / sd)), i = Math.floor(f), j = Math.floor(g), k = j * W + i, a = f - i, c = g - j;
        return (ground[k] * (1 - a) + ground[k + 1] * a) * (1 - c) + (ground[k + W] * (1 - a) + ground[k + W + 1] * a) * c;
    };
    yield;

    // ---- as it is seen: for every place in the picture of it how far to the front the ground is that shows there (-1: none does),
    // how dark it is there, and which way the slope runs
    const cells = W * (NV + 1), seen = new Float32Array(cells).fill(-1), dark = new Float32Array(cells), wx = new Float32Array(cells), wv = new Float32Array(cells);
    for (let i = 0; i <= NX; i++) {
        let row = 0, was = ground[ND * W + i] - LOOK * ND * sd, edge = -99, deep = 0;
        for (let j = ND - 1; j >= 0 && row <= NV; j--) {
            const y = ground[j * W + i] - LOOK * j * sd;
            for (; row <= NV && row / NV <= y; row++) seen[row * W + i] = (j + (y > was ? Math.min(1, (y - row / NV) / (y - was)) : 0)) * sd;
            was = y;
        }
        const x = i * sx - reach, e = 0.012 * R, x0 = Math.max(-reach, x - e), x1 = Math.min(reach, x + e);
        for (let r = 0; r < row; r++) {
            const k = r * W + i, d = seen[k], d0 = Math.max(0, d - e), a = (height(x1, d) - height(x0, d)) / (x1 - x0), c = (height(x, d + e) - height(x, d0)) / (d + e - d0), n = Math.round(d / sd) * W + i;
            if (r && seen[k - W] - d > 0.04) { edge = r; deep = Math.min(1, (seen[k - W] - d - 0.04) / 0.10); }
            // darker away from the light, in hollows, and behind the edge of a fold
            const t = 0.70 - 0.76 * (0.72 * a + 0.52 - 0.46 * c) / Math.sqrt(a * a + c * c + 1) + 4 * (about[n] - ground[n]) / R + (r - edge < 15 ? 0.26 * deep * Math.pow(1 - (r - edge + 1) / 16, 1.5) : 0);
            dark[k] = Math.max(0, Math.min(1, t * (1.12 - 0.27 * Math.min(1, t))));
            const p = -a * (open ? 2.8 : steep ? 1 : 1.3), q = LOOK * c - a * a - c * c, w = Math.hypot(p, q) || 1;
            wx[k] = p / w; wv[k] = q / w;
        }
        if (i % 4 === 0) yield;
    }
    const cell = (x, v) => { const i = Math.round((x + reach) / sx), r = Math.round(v * NV), k = r * W + i; return i < 0 || i > NX || r < 0 || r > NV || seen[k] < 0 ? -1 : k; };
    const shade = (x, v) => { const k = cell(x, v); return k < 0 ? 0 : dark[k]; };
    const round = softened(dark, W, NV + 1, 5);           // how dark it is round about
    yield;

    // ---- the strokes
    const list = [], put = (kind, x0, v0, x1, v1, xm, vm, half, strong, rank) => {
        const h0 = at(x0), h1 = at(x1), dx = x1 - x0, dv = v1 - v0, bend = ((vm - (v0 + v1) / 2) * dx - (xm - (x0 + x1) / 2) * dv) / (dx * dx + dv * dv);
        list.push([x0 / wide, Math.max(0, h0 - v0), x1 / wide, Math.max(0, h1 - v1), half, Math.max(-0.14, Math.min(0.14, bend)), kind, random(), h0, Math.min(1, Math.max(0, 0.75 * (1 - v0) + some(0, 0.25))), strong, rank, h1]);
    };
    // (where there are some already, so that they lie side by side and never cross)
    const G = 0.027 * B, GW = Math.ceil(2 * reach / G) + 4, first = new Int32Array(GW * (Math.ceil(1 / G) + 4)).fill(-1), next = [], tx = [], tv = [];
    const box = (x, v) => (Math.floor(v / G) + 1) * GW + Math.floor((x + reach) / G) + 1, apart = t => B * (0.026 - 0.0185 * Math.min(1, 1.2 * t));
    const crowded = (x, v, r) => {
        const k = box(x, v);
        for (let b = k - GW; b <= k + GW; b += GW) for (let c = b - 1; c <= b + 1; c++) for (let n = first[c]; n >= 0; n = next[n]) { const dx = tx[n] - x, dv = tv[n] - v; if (dx * dx + dv * dv < r * r) return true; }
        return false;
    };
    const taken = (x, v) => { const c = box(x, v); next.push(first[c]); first[c] = tx.length; tx.push(x); tv.push(v); };
    // one from (x, v) down the slope, so long if nothing comes in its way; close: it keeps away from the others
    const hang = (kind, x, v, long, half, strong, rank, close) => {
        const step = 0.010 * B, X = [x], V = [v];
        let k = cell(x, v), a = wx[k], b = wv[k];
        if (k < 0 || Math.abs(x) > wide || (close && crowded(x, v, apart(dark[k])))) return;
        const pale = Math.min(1, 0.25 + v / 0.25);          // (the foot is lost in the mist)
        for (let went = 0; went < long; went += step) {
            const p = 0.55 * a + 0.45 * wx[k], q = 0.55 * b + 0.45 * wv[k], w = Math.hypot(p, q) || 1;
            if ((p * a + q * b) / w < 0.9) break;           // (a crease)
            a = p / w; b = q / w; x += a * step; v += b * step;
            const n = cell(x, v);
            if (n < 0 || Math.abs(seen[n] - seen[k]) > 0.09 || (close && went > step && crowded(x, v, 0.32 * apart(dark[n])))) break;
            k = n; X.push(x); V.push(v);
        }
        const n = X.length - 1;
        if (n < 5) return;
        if (close) X.forEach((x, j) => { for (const o of open ? [-2 * wide, 0, 2 * wide] : [0]) if (Math.abs(x + o) < reach) taken(x + o, V[j]); });
        put(kind, X[0], V[0], X[n], V[n], X[n + 1 >> 1], V[n + 1 >> 1], half, strong * pale, rank);
    };
    // a line along a path of places [x, v], in several strokes, which grow fainter
    const draw = (path, strong, half) => {
        for (let k = 0; k < path.length - 2;) {
            const n = Math.min(path.length - 1, k + Math.round(some(3, 7) * R)), a = path[k], b = path[n], m = path[(k + n) >> 1], far = k / path.length;
            const e = 0.03 * R, parts = Math.min(1, Math.max(0, (Math.max(Math.abs(shade(m[0] + e, m[1]) - shade(m[0] - e, m[1])), Math.abs(shade(m[0], m[1] + e) - shade(m[0], m[1] - e))) - 0.10) / 0.25));
            if (Math.abs(a[0]) <= wide && random() > 0.08 + 0.5 * far && parts > 0.1) put(STROKE.LINE, ...a, ...b, ...m, half * some(0.7, 1.25) * (1.15 - 0.5 * far), strong * some(0.7, 1) * (1 - 0.6 * far) * parts, 0.3 * random());
            k = Math.max(k + 1, n - (random() < 0.6 ? 1 : 0));
        }
    };

    // the ridges, as far as they show and have a light and a dark side
    const shown = [];
    for (const { path, level, strong } of ridges) {
        let part = [];
        const done = () => { const a = part[0], b = part[part.length - 1]; if (part.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.10 * R) shown.push({ path: part, level, strong }); part = []; };
        for (const [x, d, y] of path) {
            const v = y - LOOK * d, k = cell(x, v), e = 0.022 * R;
            if (k >= 0 && v > 0.02 && Math.abs(seen[k] - d) < 0.07 && (!part.length || v < part[part.length - 1][1]) && Math.abs(shade(x + e, v) - shade(x - e, v)) > (level || open ? 0.2 : 0.08)) part.push([x, v]); else done();
        }
        done();
        yield;
    }
    // a mountain has them drawn, and the edges of its folds
    if (!open) {
        for (const { path, level, strong } of shown) if (level < 2) draw(path, strong * (level ? 0.7 : 0.85), level ? 0.0011 : 0.0013);
        const edges = [];
        for (let i = 0; i <= NX; i++) for (let r = 1; r < NV; r++) { const k = r * W + i; if (seen[k + W] >= 0 && seen[k] - seen[k + W] > 0.07) edges.push([i, r]); }
        while (edges.length) {
            const run = [edges.shift()];
            for (let n; (n = edges.findIndex(e => e[0] === run[run.length - 1][0] + 1 && Math.abs(e[1] - run[run.length - 1][1]) < 5)) >= 0;) run.push(edges.splice(n, 1)[0]);
            if (run.length * sx > 0.09 * R) draw(run.map(([i, r]) => [i * sx - reach, (r + 0.5) / NV]), 0.6, 0.0012);
        }
        yield;
    }

    // the texture strokes: first those that hang from the ridges and from the outline, then more wherever there is room
    const cun = (x, v, strong) => {
        const k = cell(x, v), t = k < 0 ? 0 : dark[k];
        if (k < 0 || random() > 4 * (t - (open ? 0.16 : 0.06)) * Math.min(1, Math.max(0, (round[k] - 0.09) / 0.14))) return;       // (none on its own in the light)
        const axe = steep && random() < 0.55;
        hang(axe ? STROKE.AXE : STROKE.HEMP, x, v, B * some(0.11, 0.30) * (axe ? 0.55 : 1), axe ? some(0.0024, 0.0052) : some(0.0008, 0.0016), strong * (0.17 + 0.62 * t) * some(0.7, 1.15), some(0.1, 1), true);
    };
    for (const { path, strong } of shown) {
        for (const [x, v] of path) for (const side of [1, -1, 1]) cun(x + side * B * some(0.002, 0.008), v - B * some(0, 0.01), 0.85 + 0.15 * strong);
        yield;
    }
    for (let x = -0.99 * wide; x < 0.99 * wide; x += 0.010 * B) cun(x, at(x) - B * some(0.004, 0.012), 0.9);
    const many = (open ? 3 : steep ? 1.5 : 1) * wide / (B * B), anywhere = () => some(-1, 1) * wide;
    for (let k = 0; k < 5200 * many; k++) { cun(anywhere(), some(0.03, 1), 0.95); if (k % 32 === 0) yield; }
    // the side of a dry brush over the shade; and a few dark strokes where it is deepest
    for (let k = 0; k < 1100 * many; k++) {
        const x = anywhere(), v = some(0.05, 1), t = shade(x, v);
        if (random() < 1.3 * t - 0.15) hang(STROKE.RUB, x, v, B * some(0.10, 0.22), some(0.004, 0.009), some(0.25, 0.55) * (0.4 + 0.6 * t), some(0.2, 1), false);
        if (k % 32 === 0) yield;
    }
    for (let k = 0; k < 420 * many; k++) {
        const x = anywhere(), v = some(0.08, 1);
        if (random() < 2.2 * shade(x, v) - 1.2) hang(steep && random() < 0.55 ? STROKE.AXE : STROKE.HEMP, x, v, B * some(0.07, 0.16), some(0.0009, 0.0018), some(0.6, 0.95), some(0, 0.5), false);
        if (k % 32 === 0) yield;
    }
    list.sort((a, b) => a[STROKE.NUMBERS - 2] - b[STROKE.NUMBERS - 2]);
    yield;

    // ---- the wash
    const width = open ? 512 : 96, tall = 64, bytes = new Uint8Array(width * tall * 2), soft = softened(dark, W, NV + 1, 1);
    for (let i = 0; i < width; i++) {
        const x = (2 * (i + 0.5) / width - 1) * wide, top = at(x), f = (x + reach) / sx, c = Math.min(NX - 1, Math.floor(f));
        for (let j = 0; j < tall; j++) {
            const v = top - (j + 0.5) / tall, k = Math.max(0, Math.round(v * NV)) * W + c, n = 2 * (j * width + i);
            bytes[n] = v > 0 ? 255 * Math.min(1, (soft[k] + (soft[k + 1] - soft[k]) * (f - c)) * Math.min(1, v / 0.3)) : 0;
            bytes[n + 1] = 255 * Math.min(1, top);
        }
        if (i % 32 === 0) yield;
    }
    return { strokes: list, wash: { width, height: tall, bytes } };
}

// ---- and how that is drawn: the wash of a mountain and then all its strokes at once, onto a sheet of their own (r: ink, g: wash),
// from which landSource takes them. Each only as far as its range shows, from what stands in front of it up to its outline.
const strokeLandSource = `
    precision highp float;
    uniform sampler2D uLand;                    // see strokesStand
    uniform vec4 range;                         // as in landSource
    uniform vec4 frame;                         // width of the picture, one pixel, how large the brush is, how many of the strokes there are
    // at x across the picture: how high the outline of the range is in it, and how high what stands in front of that; and by how much
    // a beat heaves the range there
    vec2 landOf (vec4 h) { return 2.55 * (h.xz + h.yw / 255.0) - 0.5; }
    #define landAt(place) landOf(texture2D(uLand, vec2(place, 0.5 * range.w)))
    #define landLod(place) landOf(texture2DLod(uLand, vec2(place, 0.5 * range.w), 0.0))
    #define liftLod(place) landOf(texture2DLod(uLand, vec2(place, 0.5 * range.w + 0.5), 0.0)).x
`;
const strokeVertexSource = strokeLandSource + `
    attribute vec3 aPosition;                   // where in it: along it (0 to 1) and to which side; how broad a stroke can be there
    attribute vec4 aWay;                        // the two places it goes between: across the mountain, and how far below its outline
    attribute vec4 aBrush;                      // half its width; how far it bends; its kind, its seed
    attribute vec4 aInk;                        // how high the mountain is where it begins, when it is painted, how strong, how soon it is left out
    attribute float aEnd;                       // how high the mountain is where it ends
    uniform sampler2D uBrush;                   // see landBrushSource
    uniform vec3 hill;                          // the middle of the mountain, half its width, how much of it has been painted
    uniform float high[9];                      // how high it is, at places from one end of it to the other
    varying vec4 vAt;                           // along it, across it, how long it is, half its width: in heights of the picture
    varying vec4 vInk;                          // its kind, how strong, its seed, how far it has been painted
    varying float vPress;                       // how hard the brush is pressed there

    float highAt (float u) { float at = clamp(4.0 * u + 4.0, 0.0, 7.999); int k = int(at); return mix(high[k], high[k + 1], at - float(k)); }
    void main () {
        float x0 = hill.x + aWay.x * hill.y, x1 = hill.x + aWay.z * hill.y, h0 = highAt(aWay.x), h1 = highAt(aWay.z);
        vec2 land0 = landLod(x0), land1 = landLod(x1);
        // both its ends keep their place below the outline; but where that is another mountain's, it goes on as if it were not there
        float lift0 = liftLod(x0), lift1 = liftLod(x1), top = max(land0.x - range.x, 1e-4), top1 = max(land1.x - range.x, 1e-4), own = top - lift0 + aEnd * h1 - aInk.x * h0 + lift1;
        vec2 from = vec2(x0 * frame.x, land0.x - aWay.y * h0), to = vec2(x1 * frame.x, range.x + min(top1, own + 0.01 * h1) - aWay.w * h1), way = to - from;
        float len = max(length(way), 1e-4), half_ = max(aBrush.x * frame.z, 0.55 * frame.y), ends = 1.7 * half_ + frame.y;
        way /= len;
        float along = mix(-ends, len + ends, aPosition.x), u = clamp(along / len, 0.0, 1.0), bend = aBrush.y * len * 4.0 * u * (1.0 - u);
        // only where this mountain is the one that shows; and where there are more than there is room for some are left out
        // (nor has land far off any strokes, and what comes nearer gets them gradually)
        float on = (1.0 - smoothstep(0.77, 0.85, range.z)) * smoothstep(0.76, 0.88, (aInk.x * h0 + lift0) / top) * smoothstep(0.5, 0.75, (own + 0.02 * h1) / top1) * clamp((frame.w - aInk.w) * 10.0, 0.0, 1.0);
        vInk = vec4(aBrush.z, aInk.z * on, aBrush.w, clamp((hill.z - aInk.y) / 0.25, 0.0, 1.0));
        vPress = 0.62 + 0.76 * texture2DLod(uBrush, vec2(aBrush.w * 5.0, along / frame.z * 1.6 + aBrush.w), 0.0).b;
        vAt = vec4(along, aPosition.y * (half_ * aPosition.z * vPress + 1.1 * frame.y), len, half_);
        vec2 at = from + way * along + vec2(-way.y, way.x) * (vAt.y + bend);
        bool hidden = max(from.y, to.y) < min(land0.y, land1.y) - 0.01;
        gl_Position = on * vInk.w > 0.0 && !hidden ? vec4(at.x / frame.x * 2.0 - 1.0, at.y * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    }
`;
// how much of the range shows at a pixel (at: its place, in heights of the picture)
const strokeShownSource = `
    float shown (vec2 at, vec2 land) { return clamp((land.x - at.y) / frame.y + 0.5, 0.0, 1.0) * clamp((at.y - land.y) / frame.y + 0.5, 0.0, 1.0); }
`;
const strokeSource = strokeLandSource + strokeShownSource + `
    uniform sampler2D uBrush;                   // see landBrushSource
    varying vec4 vAt;
    varying vec4 vInk;
    varying float vPress;

    void main () {
        float u = clamp(vAt.x / vAt.z, 0.0, 1.0), kind = vInk.x, seed = vInk.z, half_ = vAt.w, w = vAt.y;
        bool rubbed = kind > 2.5;
        float body, dry, a = 1.0;               // (STROKE_CORNERS knows how broad they get)
        if (rubbed) { body = pow(u, 0.30) * pow(1.0 - u, 0.50) * 1.6; dry = 0.62 + 0.20 * u; }
        else if (kind < 0.5) { body = pow(u, 0.30) * pow(1.0 - u, 0.45) * 1.65; dry = 0.10 + 0.45 * u; }               // a line
        else if (kind < 1.5) { body = pow(u, 0.42) * pow(1.0 - u, 0.80) * 2.0; dry = 0.10 + 0.62 * u; }                // hemp fibre
        else {                                  // an axe cut: the brush is set down on its side, at a slant
            float slant = 0.8 + 1.1 * fract(seed * 5.3);
            body = pow(u, 0.12) * pow(1.0 - u, 0.35) * 1.35; dry = 0.28 + 0.55 * u + 0.17 * w / half_;
            a = clamp((vAt.x - slant * (w + half_)) / (frame.y * sqrt(1.0 + slant * slant)) + 0.5, 0.0, 1.0);
        }
        float broad = half_ * body * vPress / frame.y, wide = max(broad, 0.6);
        a *= clamp(wide - abs(w) / frame.y + 0.5, 0.0, 1.0) * broad / wide;         // (in pixels: what is finer than one is paler instead)
        vec2 at = gl_FragCoord.xy * frame.y;
        if (a > 0.0) a *= shown(at, landAt(at.x / frame.x));
        if (a <= 0.0) discard;
        // how the hairs of the brush part and the paper takes the ink, the drier the farther the brush has gone (all of it goes with
        // the stroke, or it would crawl through it when its mountain moves)
        float hairs = texture2D(uBrush, vec2(w / max(frame.y, 0.0009) * 0.0036 + seed, vAt.x / frame.z * (rubbed ? 2.6 : 0.9) + seed * 7.0)).g, paper = texture2D(uBrush, vAt.xy * (rubbed ? 5.0 : 2.7) + vec2(seed * 3.0, seed * 11.0)).r;
        float tooth = rubbed ? 0.45 * hairs + 0.9 * paper + 0.15 - 0.5 * (1.0 - smoothstep(0.0, 0.3, u)) : 0.75 * hairs + 0.9 * paper - 0.31;
        dry += 0.32 * smoothstep(0.55, 1.0, fract(seed * 13.7));          // (and some strokes are drier than others)
        a *= smoothstep(dry - 0.2, dry + 0.16, tooth);
        if (rubbed) a *= 1.0 - smoothstep(0.35, 1.0, abs(w) / max(broad * frame.y, 1e-6));
        gl_FragColor = vec4(a * vInk.y * smoothstep(0.0, 0.12, vInk.w * 1.12 - u) * smoothstep(0.0, 0.5, vInk.w), 0.0, 0.0, 0.0);       // as far as it has been painted
    }
`;
// The wash of a mountain: it lies on it from the outline down.
const toneVertexSource = strokeLandSource + `
    attribute vec2 aPosition;                   // where in it: across it (0 to 1), and from its outline down
    uniform vec3 hill;                          // as for its strokes
    uniform float high[9];
    varying vec3 vAt;                           // across it; how high it is there; by how much a beat heaves it
    float highAt (float u) { float at = clamp(4.0 * u + 4.0, 0.0, 7.999); int k = int(at); return mix(high[k], high[k + 1], at - float(k)); }
    void main () {
        float u = aPosition.x * 2.0 - 1.0, x = hill.x + u * hill.y;
        vec2 land = landLod(x);
        vAt = vec3(aPosition.x, max(highAt(u), 1e-4), liftLod(x));
        // no lower than it shows (and a little more than that, for the outlines go up and down between two of these places)
        float y = max(land.x - aPosition.y * vAt.y, min(land.x + 0.012, max(range.x, land.y) - 0.012));
        gl_Position = vec4(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
    }
`;
const toneSource = strokeLandSource + strokeShownSource + `
    uniform sampler2D uWash;                    // see landStrokes
    uniform vec3 hill;
    varying vec3 vAt;
    void main () {
        vec2 at = gl_FragCoord.xy * frame.y, land = landAt(at.x / frame.x);
        float seen = shown(at, land), down = max(land.x - at.y, 0.0) / vAt.y;
        if (seen <= 0.0) discard;
        vec4 wash = texture2D(uWash, vec2(vAt.x, down));
        float on = (1.0 - smoothstep(0.77, 0.85, range.z)) * smoothstep(0.76, 0.88, (wash.a * vAt.y + vAt.z) / max(land.x - range.x, 1e-4)) * clamp((hill.z - 0.75 * down) / 0.35, 0.0, 1.0);
        gl_FragColor = vec4(0.0, wash.r * on * seen, 0.0, 0.0);
    }
`;
const strokePrograms = { state: 'none' }, tonePrograms = { state: 'none' };
// What it takes to draw a shape many times at once, from what textures say; null without it (then the mountains have no
// strokes, only washes)
const instancing = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2 ? null : gl.drawArraysInstanced ? gl : (() => {
    const A = gl.getExtension('ANGLE_instanced_arrays'), O = gl.getExtension('OES_vertex_array_object');
    return A && O && { vertexAttribDivisor: (...a) => A.vertexAttribDivisorANGLE(...a), drawArraysInstanced: (...a) => A.drawArraysInstancedANGLE(...a), createVertexArray: () => O.createVertexArrayOES(), bindVertexArray: a => O.bindVertexArrayOES(a) };
})();
function strokesReady () {
    if (!instancing) return false;
    const stroke = programsReady(strokePrograms, strokeVertexSource, { stroke: strokeSource }), tone = programsReady(tonePrograms, toneVertexSource, { tone: toneSource });
    return stroke && tone;
}
// A shape of corners, `size` numbers each, for aPosition of a program
function strokeShape (program, corners, size) {
    const array = instancing.createVertexArray(), at = gl.getAttribLocation(program, 'aPosition');
    instancing.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
    return array;
}

// The brushwork of a form, as landStrokes made it, for the graphics card: { strokes, ranks, wash, tones, corners, high }.
const STROKE_CORNERS = [[0, 0.95], [0.2, 1.04], [0.4, 1.03], [0.6, 0.96], [0.8, 0.82], [1, 0.5]].flatMap(([x, broad]) => [x, -1, broad, x, 1, broad]);
function strokeUpload ({ strokes, wash }, { high, open }) {
    const { program } = strokePrograms.stroke, array = strokeShape(program, STROKE_CORNERS, 3), bytes = Float32Array.BYTES_PER_ELEMENT;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(strokes.flat()), gl.STATIC_DRAW);
    ['aWay', 'aBrush', 'aInk', 'aEnd'].forEach((name, k) => {
        const at = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, k < 3 ? 4 : 1, gl.FLOAT, false, STROKE.NUMBERS * bytes, k * 4 * bytes); instancing.vertexAttribDivisor(at, 1);
    });
    instancing.bindVertexArray(null);
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, open ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, wash.width, wash.height, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, wash.bytes);
    // the wash is drawn only where there is any: in upright strips, each from where it begins to where it ends
    // (and a little farther; and above by as much as the outline, which is round, rises over a straight line between its two sides)
    const corners = [], { width: w, height: h } = wash, wide = 4, top = x => wash.bytes[2 * ((x + w) % w) + 1] / 255;
    for (let x = 0; x < w; x += wide) {
        const left = (top(x - 1) + top(x)) / 2, right = (top(x + wide - 1) + top(x + wide)) / 2;
        let round = 0;
        for (let i = 0; i < wide; i++) round = Math.max(round, top(x + i) - left - (right - left) * (i + 0.5) / wide);
        const some = y => { for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = x - 1; i <= x + wide; i++) if (wash.bytes[2 * (j * w + (i + w) % w)] > 8) return true; return false; };
        for (let y = 0, d = -1; y < h; y++) {
            if (!some(y)) continue;
            const a = x / w, b = (x + wide) / w, c = Math.max(d, (y - 2) / h - round);
            while (y < h && some(y)) y++;
            d = (y + 1) / h;
            corners.push(a, c, b, c, a, d, a, d, b, c, b, d);
        }
    }
    const tones = strokeShape(tonePrograms.tone.program, corners, 2);
    instancing.bindVertexArray(null);
    return { strokes: array, ranks: strokes.map(s => s[STROKE.NUMBERS - 2]), wash: texture, tones, corners: corners.length / 2, high };
}
// The brushwork of a form; back: of its mirror image (the light comes from the left all the same); small: for a mountain not half
// as high, which has fewer strokes. null while it is not laid out yet; then its turn comes next.
let strokesLeft = null, strokesRested = 0;          // those still to come; when it was last worked on them
const strokeName = (back, small) => `${back ? 'back' : 'front'}${small ? 'Small' : ''}`;
function strokeSet (form, back = false, small = false) {
    const name = strokeName(back, small);
    if (form[name]) return form[name];
    strokesPlan();
    strokesLeft.unshift(...strokesLeft.splice(strokesLeft.findIndex(s => s.form === form && s.name === name), 1));
    return null;
}
// All that there are, in the order in which they are laid out: the low ground first, without which there is no land.
function strokesPlan () {
    if (strokesLeft) return;
    landForms();
    const plan = (form, back, small) => {
        const build = small ? { ...form.build, high: 0.18, wide: 2.1 } : form.build;
        return { form, name: strokeName(back, small), build, steps: landStrokes(back ? u => form.at(-u) : form.at, build, seeded(form.seed + (back ? 1 : 0) + (small ? 2 : 0))) };
    };
    strokesLeft = [plan(landPlain), ...[false, true].flatMap(small => [...landPeaks, ...small ? [] : landPillars].flatMap(form => [plan(form, false, small), plan(form, true, small)]))];
}
// Lays them out, for this share of the time gone by since it last did, so that no frame has to wait for it. (Called again in the
// same frame it does nothing.)
function strokesAhead (share = 0.2) {
    const gone = performance.now() - strokesRested, ms = gone > 1000 ? 3 : share * gone;
    if (ms < 1.5) return;
    strokesPlan();
    for (const until = performance.now() + ms; strokesLeft.length && performance.now() < until;) {
        const { form, name, build, steps } = strokesLeft[0], { done, value } = steps.next();
        if (done) { form[name] = strokeUpload(value, build); strokesLeft.shift(); }
    }
    strokesRested = performance.now();
}
// The sheet it is drawn onto: the one given, or a new one if it does not fit (any more).
function strokeSheet (sheet, width, height) {
    if (sheet && sheet.width === width && sheet.height === height) return sheet;
    releaseTarget(sheet);
    return createFBO(width, height, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
}
// How high the first `count` ranges stand in the picture, from their heights as landPack packed them, for uLand: rg the outline
// of each, ba the highest of what stands in front of it; -0.5 to 2.05 heights of the picture. And above these rows as many again:
// how much of that is the beat's (lift: see landRows; nothing where there is none).
const strokeStands = new Uint8Array(LAND.COLUMNS * LAND.RANGES * 8), strokeFront = new Float32Array(LAND.COLUMNS);
let strokeLand = null;
function strokesStand (bytes, count, lift) {
    const N = LAND.COLUMNS, put = (at, high) => { const x = 100 * Math.min(2, Math.max(0, high + 0.5)); strokeStands[at] = Math.floor(x); strokeStands[at + 1] = Math.round((x % 1) * 255); };
    strokeFront.fill(-0.5);
    for (let i = 0; i < count; i++) {
        const foot = landRange[i * 4], tall = landRange[i * 4 + 1] * LAND.TALLEST / 255, shows = landPlace[i * 4 + 2] >= 0.5;
        for (let k = 0, at = i * N * 4; k < N; k++, at += 4) {
            const high = foot + (bytes[at] + bytes[at + 1] / 255) * tall;
            put(at, high); put(at + 2, strokeFront[k]); put(at + N * LAND.RANGES * 4, lift ? lift[i * N + k] * landRange[i * 4 + 1] : 0);
            if (shows && high > strokeFront[k]) strokeFront[k] = high;
        }
    }
    strokeLand = landTexture(strokeLand, strokeStands, 2 * LAND.RANGES);
}
// Draws the brushwork of the ranges in landRange, `count` of them; bytes: their heights, as landPack packed them. hills(i): the
// mountains of range i, as { set, x, wide, high, calm, painted }: set as strokeSet gives it, x and wide across the picture, high in
// heights of it, or nine of them from one end of the mountain to the other; calm: how high it stands but for the beats; painted:
// how much of it is. brush(i): how large the brush is there. lift: see strokesStand.
const strokeHigh = new Float32Array(9);
function strokesDraw (sheet, bytes, count, hills, brush, lift) {
    const aspect = sheet.width / sheet.height, pixel = 1 / sheet.height;
    strokesStand(bytes, count, lift);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
    gl.viewport(0, 0, sheet.width, sheet.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.clearColor(0, 0, 0, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    const lists = Array.from({ length: count }, (_, i) => landRange[i * 4 + 2] > 0.85 ? [] : hills(i).filter(m => m.calm > 0.004 && m.x + m.wide > 0 && m.x - m.wide < 1));
    const each = ({ program, uniforms }, draw) => {
        gl.useProgram(program);
        gl.uniform1i(uniforms.uLand, 0);
        if (uniforms.uBrush) gl.uniform1i(uniforms.uBrush, landBrush.attach(1));
        lists.forEach((list, i) => {
            if (!list.length) return;
            gl.uniform4fv(uniforms.range, landRange.subarray(i * 4, i * 4 + 4));
            for (const m of list) {
                gl.uniform3f(uniforms.hill, m.x, m.wide, m.painted);
                gl.uniform1fv(uniforms['high[0]'], m.high.length ? m.high : strokeHigh.fill(m.high));
                draw(m, brush(i), uniforms);
            }
        });
    };
    each(tonePrograms.tone, ({ set: { wash, tones, corners } }, size, u) => {
        gl.uniform1i(u.uWash, 2);
        gl.uniform4f(u.frame, aspect, pixel, size, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, wash);
        instancing.bindVertexArray(tones);
        gl.drawArrays(gl.TRIANGLES, 0, corners);
    });
    each(strokePrograms.stroke, ({ set, calm }, size, u) => {
        // the lower it stands, the fewer of them
        const { strokes, ranks, high } = set, much = Math.min(1.1, Math.max(0.1, calm / (size * high)));
        let n = 0, end = ranks.length;
        while (n < end) { const k = (n + end) >> 1; if (ranks[k] < much) n = k + 1; else end = k; }
        instancing.bindVertexArray(strokes);
        gl.uniform4f(u.frame, aspect, pixel, size, much);
        instancing.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, STROKE_CORNERS.length / 3, n);
    });
    instancing.bindVertexArray(null);
    gl.disable(gl.BLEND);
}

const newRange = () => ({ hills: [], from: Math.random(), shift: 0, rise: 0, riseV: 0, show: 0 });
// The landscape, made on first use. Whoever plays it asks for it on every frame, which keeps it on the screen.
function landscape () {
    if (!land) {
        landForms();
        land = {
            ranges: Array.from({ length: LAND.RANGES }, newRange), travel: 0, waves: [], notes: [], aspect: 1,
            play: { low: 0, mid: 0, high: 0, loud: 0, kick: 0, hat: 0 },
            sun: { x: 0.7, show: 0, up: 0, upV: 0, left: 0 },
            geese: Array.from({ length: LAND.GEESE }, () => ({ tip: 0.3, v: 0, wait: -1, hit: 0 })), skein: { at: -0.2, high: 0.82, way: 1, size: 5, rest: 0 },
            drift: 0, ripple: 0, stirred: 0, stand: 1, clear: 0, bytes: new Uint8Array(LAND.COLUMNS * LAND.RANGES * 4), texture: null, strokes: null, mist: null, mistToo: null, fed: false, on: false,
        };
    }
    land.fed = true;
    return land;
}

// A mountain is raised in range i: its summit at x, `wide` from there to where it ends on either side, `high` times
// landTall(). quick: how many times a second it swings; soft: how soon that dies away; stand: seconds before it sinks.
// Returns the mountain: its height may still be added to while the size of the hit that raised it is being found out.
function landRaise (i, x, wide, high, { pillars = false, quick = 1.6, soft = 0.30, stand = 2.2, sink = 1.4 } = {}) {
    const L = land, v = stageView, list = pillars ? landPillars : landPeaks;
    if (v) {
        // in a part of the stage (see SURROUND) it is as much smaller, and on an upright screen, whose parts lie one above the
        // other, in the ranges that part covers
        x = v.x0 + v.w * (v.fx ? 1 - x : x);
        i = Math.round((v.y0 + v.h * (v.fy ? 1 - i / (LAND.RANGES - 1) : i / (LAND.RANGES - 1))) * (LAND.RANGES - 1));
        wide *= v.s; high *= Math.sqrt(v.s);
    }
    const range = L.ranges[i], size = Math.min(1, 0.42 + 0.33 * L.aspect), t = i / (LAND.RANGES - 1);        // on an upright screen they are smaller
    const m = {
        x: 0.5 + (x - 0.5) / landZoom(t) + range.shift, wide: wide * size, high: high * size, unit: size * (v ? Math.sqrt(v.s) : 1), form: list[Math.floor(Math.random() * list.length)], back: Math.random() < 0.5,
        k: Math.pow(6.2832 * quick, 2), c: 2 * soft * 6.2832 * quick, stand, sink, age: 0, y: 0, v: 0, calm: 0,
    };
    range.hills.push(m);
    if (range.hills.length > LAND.HILLS) range.hills.shift();
    return m;
}
// A wave runs along the ranges both ways from x, strongest in range i.
function landWave (i, x, strong) {
    const v = stageView;
    if (v) x = v.x0 + v.w * (v.fx ? 1 - x : x);
    const w = { i, x, strong, age: 0 };
    land.waves.push(w);
    if (land.waves.length > 6) land.waves.shift();
    return w;
}

// One frame of it, after the rig has played.
function landTend () {
    const L = land;
    if (!L) return;
    if (!L.fed) { L.on = false; return; }
    if (!L.on) { L.ranges = L.ranges.map(newRange); L.waves.length = 0; L.on = true; }       // back after a while: from the beginning
    L.fed = false;
    L.aspect = canvas.width / canvas.height;
    if (config.PAUSED) return;
    if (landPrograms.state === 'ready') paceWatch(landPace, frameTime);
    const dt = frameTime, P = L.play, n = LAND.RANGES - 1, ahead = config.COMPOSITION === 'PUSH';

    // The land goes by, slowly, the near ranges faster than the far ones, and a kick gives it a nudge; or, with PUSH, we walk
    // into it: the ranges come nearer, one after another is passed, and a new one comes up at the far end.
    const walk = ahead ? composition.pace * 0.55 * dt : 0, held = gathering ? gathering.hold : 0, pan = (0.004 + 0.010 * P.loud + 0.022 * P.kick) * (1 - 0.8 * Math.max(0, held)) * dt;
    L.travel += walk;
    if (L.travel >= 1) { L.travel -= 1; L.ranges.shift(); L.ranges.push(newRange()); for (const w of L.waves) w.i--; }
    if (!ahead && L.travel > 0) L.travel = Math.max(0, L.travel - dt * 0.8);

    // before a drop all of them crouch, and leap up together as it comes (see BUILD-UP)
    L.stand = 1 - (held > 0 ? 0.62 : 0.30) * held;

    for (const w of L.waves) { w.from = w.age * 0.95; w.age += dt; w.to = w.age * 0.95; }
    L.waves = L.waves.filter(w => w.age < 1.1);

    L.ranges.forEach((range, i) => {
        const t = (i - L.travel) / n, zoom = landZoom(t);
        range.shift += pan * (1.35 - t);
        range.show = Math.min(1, range.show + dt / 0.8);
        // low hills, as high as the sound of the pitch range that belongs here: the bass in front, the treble far away
        const level = t < 0.35 ? P.low : t < 0.7 ? P.mid : P.high;
        ease(range, 'rise', 'riseV', 0.17 + 0.42 * level, 5, dt);
        for (let j = range.hills.length - 1; j >= 0; j--) {
            const m = range.hills[j], x = 0.5 + (m.x - range.shift - 0.5) * zoom;
            m.age += dt;
            for (const w of L.waves) {
                // the wave runs past: it is heaved, the less the further from where the wave began
                const off = Math.abs(x - w.x) * L.aspect;
                if (off >= w.from && off < w.to && m.age > 0.1) m.v += w.strong * 1.5 * m.high * Math.exp(-w.age / 0.5) * Math.exp(-0.5 * Math.pow((i - w.i) / 2.2, 2));
            }
            const goal = m.high * (m.age < m.stand ? 1 : Math.exp((m.stand - m.age) / m.sink)), steps = Math.ceil(dt / 0.009), h = dt / steps;
            for (let s = 0; s < steps; s++) { m.v += (m.k * (goal - m.y) - m.c * m.v) * h; m.y += m.v * h; }
            m.calm += (goal - m.calm) * (m.age < 0.15 ? 1 : 1 - Math.exp(-dt / 0.3));          // how high it stands but for the beats
            if ((m.age > m.stand && m.y < 0.01) || x + m.wide * zoom < -0.1) range.hills.splice(j, 1);
        }
    });

    // Wild geese go by in the sky, one skein after another, and beat their wings on the hats, the leader first; without any,
    // each beats them now and then of its own accord.
    const K = L.skein;
    K.at += K.way * (0.026 + 0.012 * P.loud) * dt;
    K.rest += dt;
    if (K.at < -0.4 || K.at > 1.4) Object.assign(K, { way: Math.random() < 0.5 ? 1 : -1, high: 0.74 + 0.16 * Math.random(), size: 3 + Math.floor((LAND.GEESE - 2) * Math.random()) }), K.at = K.way > 0 ? -0.1 : 1.1;
    const beats = P.hat > 0 ? P.hat : K.rest > 1.4 ? 0.5 : 0;
    if (beats) K.rest = 0;
    L.geese.forEach((g, k) => {
        if (beats && g.wait < 0) { g.wait = 0.035 * Math.ceil(k / 2); g.hit = beats; }
        if (g.wait >= 0 && (g.wait -= dt) < 0) g.v -= 9 + 9 * g.hit;
        ease(g, 'tip', 'v', 0.32, 11, dt);
    });

    const sun = L.sun;
    sun.left -= dt;
    ease(sun, 'up', 'upV', sun.left > 0 ? 1 : 0, sun.left > 0 ? 3.2 : 0.7, dt);
    // where the sun comes up the mist lifts for a while
    const lifts = sun.left > 9;
    L.clear += ((lifts ? 1 : 0) - L.clear) * (1 - Math.exp(-dt / (lifts ? 0.3 : 3.5)));
    L.drift = (L.drift + 0.012 * dt) % 1;
    L.stirred = Math.max(P.kick, L.stirred * Math.exp(-dt / 0.5));
    L.ripple = (L.ripple + (0.035 + 0.05 * L.stirred) * config.COMPOSITION_SPEED * dt) % 1;
    P.low = P.mid = P.high = P.loud = P.kick = P.hat = 0;
}

// The heights as the picture takes them, a row for each range: r + g / 255 the height, 1 standing for LAND.TALLEST;
// b how steeply it rises to the right; a how wet the ink is, 1 when it has just been put there. landLift: how much of each height
// comes from the waves alone, for the strokes, which ride on them.
const landSum = new Float32Array(LAND.COLUMNS), landWet = new Float32Array(LAND.COLUMNS), landLift = new Float32Array(LAND.COLUMNS * LAND.RANGES);
// Row i from the heights in `sum` and what is wet; slant: what a step of 1 from one place to the next is as a slope.
function landPack (bytes, i, sum, wet, slant) {
    const N = LAND.COLUMNS, reach = 9;          // (how steep it is over a stretch of it: the brush follows the flank, not every notch)
    for (let k = 0, at = i * N * 4; k < N; k++, at += 4) {
        const x = 255 * Math.min(0.999, sum[k] / LAND.TALLEST), a = Math.max(0, k - reach), b = Math.min(N - 1, k + reach), slope = (sum[b] - sum[a]) / (b - a) * slant;
        bytes[at] = Math.floor(x); bytes[at + 1] = Math.round((x % 1) * 255);
        bytes[at + 2] = Math.round(127.5 + 127.5 * slope / (1 + Math.abs(slope)));
        bytes[at + 3] = Math.round(255 * Math.min(1, wet[k]));
    }
}
const landWide = (L, m, zoom) => m.wide / L.aspect * zoom * (1.16 - 0.16 * Math.min(2, m.high > 0 ? m.y / m.high : 0));         // (the higher it is drawn, the slimmer)
function landRows (L) {
    const N = LAND.COLUMNS, sum = landSum, wet = landWet, last = LAND.OUTLINE;
    landLift.fill(0);
    L.ranges.forEach((range, i) => {
        const t = (i - L.travel) / (LAND.RANGES - 1), zoom = landZoom(t), low = 0.55 * L.aspect;
        const room = Math.min(0.97 * LAND.TALLEST, (0.93 - landFoot(t)) / landTall(t)), knee = 0.85 * room;
        for (let k = 0; k < N; k++) {
            const h = L.stand * range.rise * landLowAt(range.from + (0.5 + ((k + 0.5) / N - 0.5) / zoom + range.shift) * low);
            sum[k] = h * h * h * h; wet[k] = 0;
        }
        for (const m of range.hills) {
            if (m.y < 0.004) continue;
            // however hard it leaps, its summit stays in the picture: the last bit of the way gets harder and harder
            let y = m.y * L.stand;
            if (y > knee) y = knee + (room - knee) * (1 - Math.exp((knee - y) / (room - knee)));
            // a swell at first, rock when it has come to rest; and the higher it is drawn, the slimmer
            const rock = 1 - Math.exp(-m.age / 0.32), fresh = Math.exp(-m.age / 0.7), line = m.form.line;
            const wide = landWide(L, m, zoom), at = 0.5 + (m.x - range.shift - 0.5) * zoom;
            const from = Math.max(0, Math.ceil((at - wide) * N - 0.5)), to = Math.min(N - 1, Math.floor((at + wide) * N - 0.5));
            for (let k = from; k <= to; k++) {
                const u = ((k + 0.5) / N - at) / wide, x = (m.back ? 1 - u : 1 + u) * 0.5 * last, j = Math.floor(x), f = x - j;
                const swell = (1 - u * u) * (1 - u * u), h = y * (swell + (line[j] + (line[j + 1] - line[j]) * f - swell) * rock), h4 = h * h * h * h;
                sum[k] += h4; wet[k] += h4 * fresh;
            }
        }
        // the soft greater of them all, with the waves running over it
        for (let k = 0; k < N; k++) { wet[k] /= sum[k] + 1e-9; sum[k] = Math.sqrt(Math.sqrt(sum[k])); }
        for (const w of L.waves) {
            const a = 0.16 * w.strong * (1 - Math.exp(-w.age / 0.03)) * Math.exp(-w.age / 0.45) * Math.exp(-0.5 * Math.pow((i - w.i) / 2, 2));
            if (a < 0.003) continue;
            for (let k = 0; k < N; k++) { const d = (Math.abs((k + 0.5) / N - w.x) * L.aspect - w.to) / 0.075; if (d > -3 && d < 3) { const h = a * Math.exp(-d * d); sum[k] += h; landLift[i * N + k] += h; } }
        }
        landPack(L.bytes, i, sum, wet, landTall(t) * N / L.aspect);
    });
    return L.bytes;
}

// ---- how it is painted

// What the brush leaves, once for all in a texture that repeats. r: clouds, for washes; g: the hairs of a dry brush, which run
// along the second coordinate; b: softer clouds, for how hard it is pressed; a: grain.
const landBrushSource = `
    precision highp float;
    varying vec2 vUv;

    float hash (vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise (vec2 p, vec2 n) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec4 c = vec4(mod(i, n), mod(i + 1.0, n));
        return mix(mix(hash(c.xy), hash(c.zy), f.x), mix(hash(c.xw), hash(c.zw), f.x), f.y);
    }
    float cloud (vec2 uv, vec2 n) {
        float sum = 0.0, a = 0.5;
        for (int i = 0; i < 6; i++) { sum += a * noise(uv * n, n); n *= 2.0; uv += 0.0; a *= 0.5; }
        return sum;
    }

    void main () {
        float hairs = 0.55 * noise(vUv * vec2(96.0, 7.0), vec2(96.0, 7.0)) + 0.45 * noise(vUv * vec2(200.0, 17.0), vec2(200.0, 17.0));
        gl_FragColor = vec4(cloud(vUv, vec2(4.0)), smoothstep(0.12, 0.88, hairs), noise(vUv * 12.0, vec2(12.0)), 0.6 * noise(vUv * 256.0, vec2(256.0)) + 0.4 * noise(vUv * 128.0, vec2(128.0)));
    }
`;

const landSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uRanges;                  // see landRows
    uniform sampler2D uBrush;                   // see landBrushSource
    uniform sampler2D uSheet;                   // the paper (see sheetShaderSource)
    uniform sampler2D uMist;                    // the fluid, seen from afar (see landMist)
    uniform sampler2D uStrokes;                 // the brushwork (see strokeSource)
    uniform vec4 range[${LAND.RANGES}];         // from the nearest to the farthest: where its foot is, how high a mountain of height 1 is, how far off it is, its row
    uniform vec4 place[${LAND.RANGES}];         // where in its clouds it begins, how much larger everything on it is; how much of it shows
    uniform vec4 frame;                         // width of the picture, one pixel, how strong the ink is, how thick the mist
    uniform vec4 sun;                           // its place, its radius, how much of it shows
    uniform vec4 goose[${LAND.GEESE}];          // its place, half its span, how high the tips of its wings are
    uniform vec4 water;                         // MIRROR: how high the lake stands and how much the land is drawn together above it, how far its ripples have come, how it is stirred
    uniform vec2 drift;                         // how far the mist has come
    uniform vec3 night;                         // CHROME, OIL: how much it is night, how much of an oil film the light is, how much of the ink's own colour it keeps
    uniform vec3 near;                          // the inks, as what they take out of the light: in front,
    uniform vec3 far;                           // far off,
    uniform vec3 stain;                         // and a second one here and there

    const vec3 SHEET = ${SHEET};
    const vec3 CINNABAR = vec3(0.24, 1.42, 1.75);

    vec3 mountain (float x, float down, float high, float up, float t, float steep, float wet, vec4 place, float mist, vec2 strokes) {
        float lit = steep / (0.7 + abs(steep));        // the light comes from the left: lit is 1 on a face towards it
        vec2 q = vec2(x * frame.x, up) / place.y + place.xw;
        vec4 broad = texture2D(uBrush, q * vec2(0.9, 0.9)), fine = texture2D(uBrush, q * vec2(2.1, 2.1) + 0.31);
        float tall = high + 0.05;
        // a wash that thins out down the slope: a pale one, for the lit side stays paper (by night it is the light, and lies on all of it)
        float wash = exp(-down / (0.34 * tall)) * (0.35 + 0.9 * broad.r) * mix(mix(0.25, 0.85, smoothstep(0.45, 0.95, t)), 0.80 - 0.30 * lit, night.x);
        // the line of the crest, swelling and thinning like a brush's
        float off = down / sqrt(1.0 + steep * steep);
        float thick = (0.0007 + 0.0034 * fine.r * fine.r) * (1.0 - 0.5 * t) * (1.0 - 0.35 * lit), wide = max(thick, 0.8 * frame.y);      // (finer than a pixel: paler)
        float line = exp(-off * off / (wide * wide)) * thick / wide * (0.55 + 0.6 * broad.r);
        // what the brush has left on it (see strokesDraw): strokes, and washes, which are cloudy
        float tone = smoothstep(0.08, 0.95, strokes.y + 0.42 * (broad.r - 0.5) * smoothstep(0.0, 0.3, strokes.y)) * (0.55 + 0.45 * broad.b);
        float d = wash + (1.15 * strokes.x + 1.25 * tone) * (1.0 - 0.7 * t) + 0.95 * line * (1.0 - 0.6 * t);
        d *= 1.0 + 0.35 * wet;
        // its foot is lost in the mist, which lies unevenly; and what drifts in front of it hides more of it the farther off it is
        d *= smoothstep(-0.02, 0.15 - 0.06 * t, up + 0.12 * (broad.r - 0.5)) * smoothstep(0.0, 0.03, high) * exp(-mist * (0.5 + 2.2 * t));
        d *= mix(1.0, 0.26, pow(t, 0.75)) * frame.z;
        vec3 ink = mix(near, far, t);
        ink = mix(ink, stain, 0.75 * smoothstep(0.40, 0.72, texture2D(uBrush, q * 0.23 + 0.7).r) * (1.0 - 0.7 * t));
        d = min(d, 1.7);
        if (night.x == 0.0) return exp(-d * ink);
        // by night the ink is light on a black sheet: silver, brightest on the crests, or the colours of a film of oil
        float shine = 1.0 - exp(-1.5 * d * d - 0.25 * d);
        vec3 film = 0.5 + 0.5 * cos(6.2831853 * (0.7 * down / tall + 1.5 * broad.r + 0.16 * lit + 0.35 * t + vec3(0.0, 0.33, 0.67)));
        vec3 light = mix(vec3(0.80, 0.87, 0.97), 0.25 + 1.05 * film, night.y);
        return mix(light, light * 1.6 * exp(-0.55 * ink), night.z) * shine * (1.0 + 0.5 * line + 0.5 * wet);
    }

    void main () {
        vec4 sheet = texture2D(uSheet, vUv);
        vec2 uv = vUv;
        float shown = 1.0, glitter = 0.0;
        if (water.x > 0.0) {
            // a lake in front of the land, and the land once more in it, upside down: broken up by the ripples, the more the nearer they are, and paler
            float deep = max(water.x - vUv.y, 0.0) / water.x;
            uv.y = abs(vUv.y - water.x) / water.y;
            if (vUv.y < water.x) {
                vec2 q = vec2(vUv.x * frame.x, 1.0 / (0.12 + deep));
                float swell = texture2D(uBrush, q * vec2(0.55, 0.30) + vec2(0.0, water.z)).r - 0.47, fine = texture2D(uBrush, q * vec2(1.7, 0.95) + vec2(0.3, 2.0 * water.z)).r - 0.47;
                uv += vec2(0.020 / frame.x, 0.085) * (swell + 0.6 * fine) * (0.25 + deep) * (0.7 + water.w);
                uv.y = max(uv.y, 0.0);
                shown = (0.72 - 0.42 * deep) * (1.0 - 0.8 * smoothstep(0.10, 0.17, fine + 0.10 * deep)) * smoothstep(0.0, 0.02, deep);
                // and a path of light under the sun
                float side = (vUv.x - sun.x) * frame.x / (sun.z * (0.8 + 0.9 * deep));
                glitter = sun.w * exp(-side * side) * smoothstep(-0.02, 0.09, fine + 0.6 * swell) * smoothstep(0.0, 0.08, deep) * (1.0 - 0.6 * deep);
            }
        }
        float x = uv.x * frame.x, left = 1.0;
        float mist = frame.w * texture2D(uMist, uv).r * (0.55 + 0.9 * texture2D(uBrush, vec2(x, uv.y * 1.6) * 0.42 + drift).r);
        vec3 sum = vec3(0.0);
        vec2 strokes = texture2D(uStrokes, uv).rg;
        for (int i = 0; i < ${LAND.RANGES}; i++) {
            vec4 r = range[i], h = texture2D(uRanges, vec2(uv.x, r.w));
            float high = (h.r + h.g / 255.0) * ${LAND.TALLEST.toFixed(1)} * r.y, down = r.x + high - uv.y, v = h.b * 2.0 - 1.0, steep = v / (1.004 - abs(v));
            float a = clamp(0.5 + down / (frame.y * sqrt(1.0 + steep * steep)), 0.0, 1.0) * place[i].z;
            if (a <= 0.0) continue;
            sum += left * a * mountain(uv.x, max(down, 0.0), high, uv.y - r.x, clamp(r.z, 0.0, 1.0), steep, h.a, place[i], mist, strokes);
            left *= 1.0 - a;
            if (left < 0.01) break;
        }
        if (left > 0.0) {
            // the sky: paper, the sun when it is up, and wild geese going by
            vec2 q = (uv - sun.xy) * vec2(frame.x, water.y);
            float geese = 0.0;
            for (int i = 0; i < ${LAND.GEESE}; i++) {
                vec4 g = goose[i];
                vec2 p = (uv - g.xy) * vec2(frame.x, water.y) / g.z;
                float u = abs(p.x);
                if (u < 1.0 && abs(p.y) < 1.4) geese = max(geese, clamp(0.5 + (0.03 + 0.12 * (1.0 - u) * (1.0 - u) - 0.8 * abs(p.y - u * (g.w + 0.5 * (1.0 - u)))) * g.z / frame.y, 0.0, 1.0));
            }
            float off = length(q) - sun.z * (1.0 + 0.05 * (sheet.b - 0.5) + 0.02 * (sheet.r - 0.5));
            float disc = clamp(0.5 - off / (frame.y * 1.6), 0.0, 1.0) * sun.w * exp(-mist);
            if (night.x == 0.0) sum += left * exp(-CINNABAR * (0.85 + 0.35 * sheet.r) * disc - near * 0.7 * geese);
            else sum += left * mix(vec3(0.98, 0.95, 0.86) * (0.80 + 0.35 * sheet.b) * disc + vec3(0.10, 0.12, 0.16) * exp(-4.0 * max(off, 0.0) / sun.z) * sun.w * (1.0 - disc), vec3(0.42, 0.46, 0.52) * (1.0 - 0.9 * disc), geese);      // the moon
        }
        gl_FragColor = vec4(night.x == 0.0 ? SHEET * (0.965 + 0.05 * sheet.g) * (0.985 + 0.03 * sheet.r) * mix(vec3(1.0), sum, shown) * exp(-CINNABAR * 0.75 * glitter)
                                           : (vec3(0.026, 0.029, 0.036) + sum * shown + vec3(0.55, 0.56, 0.53) * glitter) * (0.93 + 0.12 * sheet.g), 1.0);
    }
`;

const landPrograms = { state: 'none' };
// (that of its strokes is waited for as well, and the low ground has to be laid out; a graphics card that cannot draw strokes has
// the washes alone)
function landReady () {
    const picture = programsReady(landPrograms, screenVertexSource, { brush: landBrushSource, land: landSource });
    if (!strokesReady()) return picture && [strokePrograms, tonePrograms].every(p => p.state !== 'asked');
    landForms();
    const laid = strokeSet(landPlain);
    if (!laid) strokesAhead(land && land.on ? 0.5 : undefined);
    return picture && !!laid;
}
// Whether the picture is the landscape; and whether it is night there (see `night` in landSource).
function landShows () { return !!land && land.on && landReady(); }
function landNight () { return [SURFACES[config.MATERIAL] ? 1 : 0, config.MATERIAL === 'OIL' ? 1 : 0, config.MATERIAL_TINT]; }

// The inks of the palette (see near, far and stain in landSource). MONO: black; SINGLE: black with a breath of the hue,
// which grows with the distance; FULL: the mineral blue and green of the old court painters.
function landInk (palette = PALETTE) {
    const take = (r, g, b) => [-Math.log(r / 0.953), -Math.log(g / 0.925), -Math.log(b / 0.863)];
    if (palette.mode === 'MONO') return [take(0.10, 0.098, 0.10), take(0.13, 0.13, 0.135), take(0.12, 0.12, 0.125)];
    if (palette.mode === 'FULL') return [take(0.05, 0.17, 0.32), take(0.14, 0.30, 0.42), take(0.08, 0.34, 0.27)];
    const tint = (s, v) => { const c = HSVtoRGB(((palette.singleHue % 1) + 1) % 1, s, v); return take(c.r, c.g, c.b); };
    return [tint(0.10, 0.10), tint(0.36, 0.22), tint(0.58, 0.34)];
}

// The mist: what is in the fluid, on a small sheet and blurred, for it has no edges.
function landMist (L) {
    const { width, height } = getResolution(64);
    if (!L.mist || L.mist.width !== width || L.mist.height !== height) {
        for (const f of [L.mist, L.mistToo]) releaseTarget(f);
        [L.mist, L.mistToo] = [0, 1].map(() => createFBO(width, height, ext.formatRGBA.internalFormat, ext.formatRGBA.format, ext.halfFloatTexType, ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST));
    }
    copyProgram.bind();
    gl.uniform1i(copyProgram.uniforms.uTexture, dye.read.attach(0));
    blit(L.mist);
    blur(L.mist, L.mistToo, 3);
    return L.mist;
}

// LAND.COLUMNS x LAND.RANGES bytes x 4 as a texture: the one given, filled again, or a new one.
function landTexture (texture, bytes, rows = LAND.RANGES) {
    gl.activeTexture(gl.TEXTURE0);
    if (!texture) {
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LAND.COLUMNS, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return texture;
}

const landRange = new Float32Array(LAND.RANGES * 4), landPlace = new Float32Array(LAND.RANGES * 4), landGeese = new Float32Array(LAND.GEESE * 4);      // what the shader takes under those names
let landBrush = null;
function landBrushes () {
    if (landBrush) return;
    gl.disable(gl.BLEND);
    landBrush = createFBO(LAND.BRUSH, LAND.BRUSH, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.useProgram(landPrograms.brush.program);
    blit(landBrush);
}
// Paints a land: the ranges, their places and the geese as they stand in the three arrays above, and the rest from v (see landSource).
function landPaint (target, v) {
    const { program, uniforms: u } = landPrograms.land, width = target == null ? gl.drawingBufferWidth : target.width, height = target == null ? gl.drawingBufferHeight : target.height;
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, v.rows);
    gl.uniform1i(u.uRanges, 0);
    gl.uniform1i(u.uBrush, landBrush.attach(1));
    gl.uniform1i(u.uSheet, v.sheet.attach(2));
    gl.uniform1i(u.uMist, v.mist.attach(3));
    gl.uniform1i(u.uStrokes, v.strokes.attach(4));
    gl.uniform4fv(u['range[0]'], landRange);
    gl.uniform4fv(u['place[0]'], landPlace);
    gl.uniform4fv(u['goose[0]'], landGeese);
    gl.uniform4f(u.frame, width / height, 1 / height, v.strong, v.thick);
    gl.uniform4f(u.sun, ...v.sun);
    gl.uniform4f(u.water, ...v.water);
    gl.uniform2f(u.drift, ...v.drift);
    gl.uniform3f(u.night, ...v.night);
    gl.uniform3fv(u.near, v.ink[0]);
    gl.uniform3fv(u.far, v.ink[1]);
    gl.uniform3fv(u.stain, v.ink[2]);
    blit(target);
}

// The low ground of a range, for strokesDraw. at(p): where place p of landLow is, across the picture; high(p): how high it stands there
function landGround (from, to, at, high) {
    const set = strokeSet(landPlain), list = [];
    if (set) for (let n = Math.floor(from); n < to; n++) {
        const stands = Float32Array.from({ length: 9 }, (_, k) => high(n + k / 8));
        list.push({ set, x: at(n + 0.5), wide: at(n + 1) - at(n + 0.5), high: stands, calm: Math.max(...stands), painted: 2 });
    }
    return list;
}
// The brushwork of the land as it stands.
function landModel (L, width, height) {
    // (on very fine screens it is somewhat coarser than they are)
    const fine = Math.min(1, Math.sqrt(2.2e6 / (width * height)));
    L.strokes = strokeSheet(L.strokes, Math.round(width * fine), Math.round(height * fine));
    if (!strokesReady()) return L.strokes;
    strokesAhead();
    const size = Math.min(1, 0.42 + 0.33 * width / height), low = 0.55 * L.aspect;
    strokesDraw(L.strokes, L.bytes, LAND.RANGES, i => {
        const t = landRange[i * 4 + 2], range = L.ranges[i], zoom = landZoom(t), tall = L.stand * landTall(t);
        const place = x => range.from + (0.5 + (x - 0.5) / zoom + range.shift) * low, list = landGround(place(0), place(1), p => 0.5 + ((p - range.from) / low - 0.5 - range.shift) * zoom, () => range.rise * tall);
        for (const m of range.hills) {
            // it is painted as it rises, from the summit down; by then it is known how high it will be
            if (m.age < 0.05) continue;
            if (m.small === undefined) m.small = !m.form.build.steep && m.high * landTall(t) < 0.26 * zoom * size;
            const set = strokeSet(m.form, m.back, m.small);
            if (!set) continue;
            if (m.begun === undefined) m.begun = m.age < 0.2 ? 0 : m.age;
            list.push({ set, x: 0.5 + (m.x - range.shift - 0.5) * zoom, wide: landWide(L, m, zoom), high: m.y * tall, calm: m.calm * tall, painted: 1.3 * Math.min(1, (m.age - m.begun) / 0.45) });
        }
        return list;
    }, i => landZoom(landRange[i * 4 + 2]) * size, landLift);
    return L.strokes;
}

const landPace = newPace();
function drawLand (target) {
    const L = land, n = LAND.RANGES, width = target == null ? gl.drawingBufferWidth : target.width, height = target == null ? gl.drawingBufferHeight : target.height;
    const aspect = width / height, sheet = paperSheet(width, height), mist = landMist(L), sun = L.sun, K = L.skein;
    L.texture = landTexture(L.texture, landRows(L));
    L.ranges.forEach((range, i) => {
        const t = (i - L.travel) / (n - 1), zoom = landZoom(t);
        landRange.set([landFoot(t), landTall(t), t, (i + 0.5) / n], i * 4);
        landPlace.set([(0.5 - 0.5 / zoom + range.shift) * L.aspect + range.from * 7, zoom, range.show * stepUp(-0.125, -0.10, t), range.from * 3], i * 4);
    });
    // (above a lake everything is drawn together: what is in the sky has to come down with it)
    const lake = config.COMPOSITION === 'MIRROR', high = y => lake ? (y - LAND.SHORE) / LAND.ABOVE : y;
    L.geese.forEach((g, k) => {
        const back = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
        landGeese.set([k < K.size ? K.at - K.way * (0.036 * back + 0.005 * side) / Math.max(0.6, aspect) * 1.6 : -9, high(K.high + 0.015 * back * side - 0.012 * back - 0.008 * g.tip), 0.0185 - 0.0010 * back, g.tip], k * 4);
    });
    landBrushes();
    landPaint(target, {
        rows: L.texture, strokes: landModel(L, width, height), sheet, mist, thick: dyeGain() * (1 - 0.65 * L.clear), strong: config.BRIGHTNESS, night: landNight(), ink: landInk(), drift: [L.drift, 0.21 * L.drift],
        water: lake ? [LAND.SHORE, LAND.ABOVE, L.ripple, L.stirred] : [0, 1, 0, 0],
        sun: [sun.x, high(0.62 + 0.24 * sun.up), 0.062 * Math.min(1, 0.6 + 0.4 * aspect), Math.min(1, sun.up * 1.6)],
    });
}

// ============================================================
// SCROLL — a whole song as one long landscape, to look along, to save and to share (the "scroll" switch).
//
// While there is sound a piece is being written down: how loud eight ranges of pitch are, twenty times a
// second, and where the drums come back after a break. Nothing else is kept, and it stays on this device.
// A piece begins with the first sound after a rest, and the last few are kept until the page is closed. An
// audio file can also be read from end to end at once, without playing it (scrollRead).
//
// From that the land is laid out, from left to right as time goes by. The bass is the nearest range and the
// treble the farthest; each mountain stands at the loudest moment of its stretch, as high as that was loud;
// where a range of pitch falls silent there is mist. A red sun marks the drums coming back (or, in a song
// where they never do, the loudest passage), and at every full minute wild geese go by, each time one more.
// It is painted by the shader of the mode (see LANDSCAPE), some hundred columns at a time, and put together
// on the page.
//
// Lengths along it are in heights of the picture, as there.
// ============================================================
const SCROLL = {
    RANGES: [[30, 80], [80, 150], [150, 250], [250, 400], [400, 700], [700, 1200], [1200, 2500], [2500, 9000]],     // Hz, from the nearest to the farthest
    RATE: 20,               // columns a second
    LONGEST: 900,           // seconds a piece can last
    KEPT: 6,                // pieces kept
    LEAST: 5,               // seconds: what is shorter is forgotten when the next begins
    REST: 2.5,              // seconds without sound that end a piece
    SPEED: 0.08,            // how far a second goes along the scroll; half as far when it would get longer than
    LENGTH: 24,             // this
    TILE: 384,              // places across it painted at a time (at SPEED there is one to a column, else 2, 4... columns to one),
    EDGE: 64,               // and beyond them on either side, for what looks past the edge, and for the strokes that come from there
    HEAD: 0.35, TAIL: 0.72, // blank paper before the first sound and after the last
};
// a number from 0 to 1 that is always the same for the same two: the land has to come out alike however often it is painted
const scrollChance = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---- what is written down

class ScrollPiece {
    constructor (name = '') {
        this.name = name;                       // a file's, or none
        this.at = new Date();
        this.n = 0;                             // columns written
        this.loud = new Uint8Array(SCROLL.RANGES.length * SCROLL.RATE * 60);        // a byte for each range in each, in decibels as Rhythm has them
        this.drops = [];                        // columns
        this.time = 0; this.quiet = 0;
        this.power = new Float64Array(SCROLL.RANGES.length); this.frames = 0;
        this.peak = 0;                          // the loudest frame
        this.done = false;                      // whether more will come
    }
    get seconds () { return this.n / SCROLL.RATE; }

    // One frame. bytes: its spectrum (see Rhythm), or null; R: its rhythm; notes: MIDI instruments (see NoteRhythm).
    hear (bytes, binHz, R, dt, notes) {
        if (this.done) return;
        let all = 0;
        SCROLL.RANGES.forEach(([lo, hi], i) => {
            let sum = 0;
            if (bytes) {
                const from = Math.max(1, Math.round(lo / binHz)), to = Math.max(from, Math.round(hi / binHz) - 1);
                for (let k = from; k <= to; k++) { const a = RHYTHM_AMP[bytes[k]]; sum += a * a; }
                sum /= to - from + 1;
            }
            if (notes) for (const N of notes) { const v = N.bands[[0, 0, 1, 2, 2, 3, 4, 5][i]]; sum += 0.0004 * v * v * v * v; }
            this.power[i] += sum; all += sum;
        });
        this.frames++;
        this.peak = Math.max(this.peak, all);
        this.quiet = R.loudness < 0.03 || all < 0.0003 * this.peak ? this.quiet + dt : 0;
        if (R.drop && (!this.drops.length || this.n - this.drops[this.drops.length - 1] > 2 * SCROLL.RATE)) this.drops.push(this.n);
        this.time += dt;
        const upto = Math.floor(this.time * SCROLL.RATE), m = SCROLL.RANGES.length;
        if (upto <= this.n) return;
        if (upto * m > this.loud.length) { const more = new Uint8Array(Math.max(upto * m, this.loud.length * 2)); more.set(this.loud); this.loud = more; }
        for (; this.n < upto; this.n++) for (let i = 0; i < m; i++)
            this.loud[this.n * m + i] = Math.max(0, Math.min(255, Math.round(255 * (10 * Math.log10(this.power[i] / this.frames + 1e-13) - RHYTHM_MIN_DB) / (RHYTHM_MAX_DB - RHYTHM_MIN_DB))));
        this.power.fill(0); this.frames = 0;
    }
    // No more will come: without the silence at its end.
    end () {
        if (this.done) return;
        this.done = true;
        this.n = Math.max(0, this.n - Math.floor(this.quiet * SCROLL.RATE));
    }
}

const scroll = { pieces: [], now: null, loops: new Map(), heard: 0 };
// once a frame, after the sound has been analysed
function scrollHear (audio) {
    const R = audio.mainRhythm, sources = audio.sources || [], now = performance.now(), dt = Math.min(1, (now - scroll.heard) / 1000);     // (by the clock, however slow the frames are)
    scroll.heard = now;
    if (!R || !audio.beatData) return;
    let P = scroll.now;
    if (P) {
        // a file that starts again from its beginning is a new piece
        let again = false;
        for (const s of sources) if (s.kind === 'file' && s.mediaEl) { const at = s.mediaEl.currentTime; if (at < (scroll.loops.get(s.id) || 0) - 1) again = true; scroll.loops.set(s.id, at); }
        if (again || P.quiet > SCROLL.REST || P.seconds >= SCROLL.LONGEST) { P.end(); P = scroll.now = null; }
    }
    if (!P) {
        if (!(R.loudness > 0.2)) return;
        P = scroll.now = scrollKeep(new ScrollPiece());
    }
    const notes = sources.filter(s => s.kind === 'midi').map(s => s.rhythm);
    P.hear(audio.beatData, audio.binToHz, R, dt, notes.length ? notes : null);
}
function scrollKeep (piece) {
    const list = scroll.pieces;
    if (list.length && list[list.length - 1].done && list[list.length - 1].seconds < SCROLL.LEAST) list.pop();
    list.push(piece);
    if (list.length > SCROLL.KEPT) list.shift();
    return piece;
}

// The spectrum an analyser gives (2048 samples, no smoothing, in Rhythm's bytes), for sound that is not being played: of two
// stretches at a time, a and b (2048 samples each), into the bytes of A and B.
function spectrumReader () {
    const N = 2048, re = new Float64Array(N), im = new Float64Array(N), cos = new Float64Array(N / 2), sin = new Float64Array(N / 2), bell = new Float64Array(N), order = new Uint16Array(N);
    for (let i = 0; i < N; i++) { bell[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N); order[i] = (order[i >> 1] >> 1) | (i & 1 ? N >> 1 : 0); }
    for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = -Math.sin(2 * Math.PI * i / N); }
    const byte = power => power > 0 ? Math.max(0, Math.min(255, Math.floor(255 * (10 * Math.log10(power / (N * N)) - RHYTHM_MIN_DB) / (RHYTHM_MAX_DB - RHYTHM_MIN_DB)))) : 0;
    return (a, b, A, B) => {
        for (let i = 0; i < N; i++) { const j = order[i]; re[j] = a[i] * bell[i]; im[j] = b[i] * bell[i]; }
        for (let size = 2; size <= N; size *= 2) {
            const half = size / 2, by = N / size;
            for (let i = 0; i < N; i += size) for (let j = i, k = 0; j < i + half; j++, k += by) {
                const x = re[j + half] * cos[k] - im[j + half] * sin[k], y = re[j + half] * sin[k] + im[j + half] * cos[k];
                re[j + half] = re[j] - x; im[j + half] = im[j] - y; re[j] += x; im[j] += y;
            }
        }
        for (let k = 0; k < N / 2; k++) {
            const m = (N - k) % N, ar = re[k] + re[m], ai = im[k] - im[m], br = im[k] + im[m], bi = re[m] - re[k];
            A[k] = byte((ar * ar + ai * ai) / 4); B[k] = byte((br * br + bi * bi) / 4);
        }
    };
}
// how long an audio file plays, seconds; NaN if that cannot be told without decoding it
const playingTime = file => new Promise(done => {
    const el = new Audio(), url = URL.createObjectURL(file), end = seconds => { URL.revokeObjectURL(url); done(seconds); };
    el.preload = 'metadata';
    el.onloadedmetadata = () => end(el.duration);
    el.onerror = () => end(NaN);
    setTimeout(end, 3000, NaN);
    el.src = url;
});
// Reads an audio file from end to end, a little in every frame, into a piece of its own, which can be looked at meanwhile.
// begun: called with it when it is there.
async function scrollRead (file, begun) {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext, data = await file.arrayBuffer(), context = new Offline(1, 1, 44100);
    const sound = await new Promise((done, failed) => { const p = context.decodeAudioData(data, done, failed); if (p && p.catch) p.catch(failed); });
    const N = 2048, rate = sound.sampleRate, hop = rate / 60, length = Math.min(sound.length, SCROLL.LONGEST * rate), frames = Math.floor(length / hop);
    const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)), read = spectrumReader(), R = new Rhythm(rate / N, N / 2);
    const part = [new Float32Array(N), new Float32Array(N)], bytes = [new Uint8Array(N / 2), new Uint8Array(N / 2)];
    const piece = scrollKeep(new ScrollPiece(file.name.replace(/\.[^.]+$/, '')));
    piece.whole = frames / 60;                  // how long it will be, seconds
    if (begun) begun(piece);
    let last = performance.now();
    for (let f = 0; f < frames;) {
        // (a third of the time, however long the frames are)
        const now = performance.now(), until = now + Math.max(8, 0.33 * (now - last));
        last = now;
        while (f < frames && performance.now() < until) {
            part.forEach((p, i) => {
                const from = Math.round((f + i) * hop) - N;
                p.fill(0);
                for (const c of channels) for (let k = Math.max(0, -from); k < N && from + k < length; k++) p[k] += c[from + k] / channels.length;
            });
            read(part[0], part[1], bytes[0], bytes[1]);
            for (let i = 0; i < 2 && f < frames; i++, f++) {
                R.update(bytes[i], f * 1000 / 60, 1.5, 150);
                if (piece.n || R.loudness > 0.05) piece.hear(bytes[i], rate / N, R, 1 / 60, null);
            }
        }
        await new Promise(requestAnimationFrame);
        if (!scroll.pieces.includes(piece)) return null;
    }
    piece.end();
    return piece;
}

// ---- how the land lies

// What of a piece is where, if a column takes up `step`. Returns that and { long: how long the land is, tops: how loud each range
// gets, ranges: [{ ground, hills }], suns }
function scrollLay (P, step) {
    const m = SCROLL.RANGES.length, n = P.n;
    landForms();
    // how loud each range is, over a moment (`length`, in heights)
    const soft = (v, length) => {
        const k = 1 - Math.exp(-step / length), out = new Float32Array(n);
        for (let i = 0, x = v[0] || 0; i < n; i++) out[i] = x += (v[i] - x) * k;
        for (let i = n - 1, x = out[n - 1] || 0; i >= 0; i--) out[i] = x += (out[i] - x) * k;
        return out;
    };
    const heard = SCROLL.RANGES.map((_, i) => { const v = new Float32Array(n); for (let k = 0; k < n; k++) v[k] = RHYTHM_AMP[P.loud[k * m + i]]; return soft(v, 0.012); });
    const tops = heard.map(v => v.reduce((a, b) => Math.max(a, b), 0)), top = Math.max(...tops, RHYTHM_SILENCE * 10);
    const ranges = heard.map((v, i) => {
        // as high as the moment is loud, and the passage it is in: a quiet verse is low country, a chorus high mountains
        const most = Math.max(tops[i], 0.01 * top), passage = soft(v, 0.22), all = Math.max(passage.reduce((a, b) => Math.max(a, b), 0), 0.005 * top), hills = [];
        const high = v.map((a, k) => Math.pow(a / most, 0.45) * Math.pow(Math.min(1, passage[k] / all), 0.75));
        // a mountain in every stretch, where it is loudest; of two that stand too close the higher
        const gap = [0.31, 0.27, 0.25, 0.23, 0.22, 0.21, 0.21, 0.22][i], every = gap / step;
        for (let j = 0; j * every < n; j++) {
            let at = Math.floor(j * every);
            for (let k = at, to = Math.min(n, (j + 1) * every); k < to; k++) if (high[k] > high[at]) at = k;
            const hill = { x: (at + 0.5) * step, high: high[at] * (0.62 + 0.62 * scrollChance(i + 1, j)), wide: gap * (0.85 + 0.75 * scrollChance(i + 11, j)), form: Math.floor(scrollChance(i + 21, j) * landPeaks.length), back: scrollChance(i + 31, j) < 0.5 };
            const last = hills[hills.length - 1];
            if (last && hill.x - last.x < 0.5 * gap) { if (hill.high <= last.high) continue; hills.pop(); }
            hills.push(hill);
        }
        return { ground: soft(high, 0.10), hills };
    });
    // The drums came back: where the bass is a good deal louder than just before, if that was heard at the time (see Rhythm's
    // drop), and where it stays a great deal louder, if not.
    const second = SCROLL.RATE, sums = new Float64Array(n + 1), often = Math.min(4 * second, n >> 1), found = [], suns = [];
    for (let k = 0; k < n; k++) sums[k + 1] = sums[k] + heard[0][k] + heard[1][k];
    const mean = (a, b) => (sums[Math.min(n, b)] - sums[Math.max(0, a)]) / Math.max(1, Math.min(n, b) - Math.max(0, a));
    let full = 0, best = 0;
    for (let k = 0; k + often <= n; k += second) { const loud = mean(k, k + often); if (loud > full) { full = loud; best = k + often / 2; } }
    const rise = (k, over) => k < 6 * second || k > n - 2 * second ? 0 : (mean(k, k + over) - mean(k - over, k)) / (full || 1);
    for (const k of P.drops) { const much = rise(k, 2 * second); if (much > 0.12) found.push({ k, much: 1 + much }); }
    for (let k = 0; k < n; k++) {
        const much = rise(k, 4 * second);
        if (much > 0.4 && much >= rise(k - 1, 4 * second) && much > rise(k + 1, 4 * second)) found.push({ k, much });
    }
    // (the surest first, and none too near to another)
    for (const { k } of found.sort((a, b) => b.much - a.much)) { const x = k * step + 0.10; if (suns.every(other => Math.abs(x - other) > 0.9)) suns.push(x); }
    if (P.done && !suns.length && n > 20 * second) suns.push(best * step);
    return { step, long: n * step, tops, ranges, suns };
}

// (all its ranges are up at once, so the near ones are lower than in the mode, or they would hide the others)
const scrollTall = t => landTall(t) * (0.72 + 0.62 * t);
// The heights at LAND.COLUMNS places from column `first` on, `each` columns apart, for the shader (see landRows).
const scrollBytes = new Uint8Array(LAND.COLUMNS * LAND.RANGES * 4);
function scrollRows (lay, first, each, open) {
    const N = LAND.COLUMNS, m = lay.ranges.length, sum = landSum, last = LAND.OUTLINE, { long } = lay, step = lay.step * each;
    landWet.fill(0);
    lay.ranges.forEach(({ ground, hills }, i) => {
        const n = ground.length, from = first * lay.step + 0.5 * step, x = k => from + k * step;
        for (let k = 0; k < N; k++) {
            const g = first + Math.floor((k + 0.5) * each), h = 0.62 * (g < 0 || g >= n ? 0 : ground[g]) * landLowAt(0.37 * i + 0.5 * x(k));
            sum[k] = h * h * h * h;
        }
        for (const hill of hills) {
            const a = Math.max(0, Math.ceil((hill.x - hill.wide - from) / step)), b = Math.min(N - 1, Math.floor((hill.x + hill.wide - from) / step)), form = landPeaks[hill.form].line;
            for (let k = a; k <= b; k++) {
                const u = (x(k) - hill.x) / hill.wide, at = (hill.back ? 1 - u : 1 + u) * 0.5 * last, j = Math.min(last - 1, Math.max(0, Math.floor(at))), h = hill.high * (form[j] + (form[j + 1] - form[j]) * (at - j));
                sum[k] += h * h * h * h;
            }
        }
        // the land begins and ends in the mist (and where more is still to come it is only just rising)
        for (let k = 0; k < N; k++) sum[k] = Math.sqrt(Math.sqrt(sum[k])) * stepUp(-0.10, 0.30, x(k)) * stepUp(long + (open ? 0 : 0.10), long - (open ? 0.12 : 0.30), x(k));
        landPack(scrollBytes, i, sum, landWet, scrollTall(i / (m - 1)) / step);
    });
    return scrollBytes;
}

// ---- how it is painted

// One tile of it, onto a canvas of its own. S: what is on the page (see scrollShow). Returns whether it could be painted already.
function scrollPaint (S, tile) {
    const { lay, high } = S, m = lay.ranges.length, N = LAND.COLUMNS, wide = S.tile + 2 * S.edge, long = wide / high, first = tile.first - SCROLL.EDGE * S.each, from = first * lay.step, night = S.night;
    // its mountains, for strokesDraw; where the strokes of one are not laid out yet they come next, and the tile has to wait
    const models = !strokesReady() ? [] : lay.ranges.map(({ ground, hills }, i) => {
        const t = i / (m - 1), tall = scrollTall(t), place = x => 0.37 * i + 0.5 * x, along = p => (p - 0.37 * i) / 0.5;
        const list = landGround(place(from), place(from + long), p => (along(p) - from) / long, p => 0.62 * tall * (ground[Math.floor(along(p) / lay.step)] || 0));
        for (const hill of hills) if (hill.x + hill.wide > from && hill.x - hill.wide < from + long) {
            const stands = hill.high * tall;
            list.push({ set: strokeSet(landPeaks[hill.form], hill.back, stands < 0.26 * landZoom(t)), x: (hill.x - from) / long, wide: hill.wide / long, high: stands, calm: stands, painted: 2 });
        }
        return list;
    });
    if (models.some(list => list.some(hill => !hill.set))) { strokesAhead(0.5); return false; }
    if (!S.target || S.target.width !== wide || S.target.height !== high) {
        releaseTarget(S.target); releaseTarget(S.sheet);
        S.target = createFBO(wide, high, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
        S.sheet = createFBO(Math.round(wide * Math.min(1, 1600 / wide)), Math.round(high * Math.min(1, 1600 / wide)), gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    }
    drawSheet(S.sheet, long, from);
    S.rows = landTexture(S.rows, scrollRows(lay, first, S.each, S.open));
    for (let i = 0; i < LAND.RANGES; i++) {
        const t = Math.min(1, i / (m - 1)), zoom = landZoom(t);
        landRange.set([landFoot(t) + 0.02, scrollTall(t), t, (i + 0.5) / LAND.RANGES], i * 4);
        landPlace.set([from / zoom + 1.7 * i, zoom, i < m ? 1 : 0, 0.61 * i], i * 4);
    }
    // the geese of the minute that is nearest to the middle of the tile
    const minute = Math.max(1, Math.round((from + long / 2) / lay.step / SCROLL.RATE / 60)), geese = minute * 60 * SCROLL.RATE * lay.step;
    for (let k = 0; k < LAND.GEESE; k++) {
        const back = Math.ceil(k / 2), side = k % 2 ? 1 : -1, shown = k < minute + 2 && geese < lay.long;
        landGeese.set([shown ? (geese - from - 0.034 * back - 0.005 * side) / long : -9, 0.90 + 0.015 * back * side - 0.010 * back, 0.0165 - 0.0008 * back, 0.22 + 0.5 * scrollChance(minute, k)], k * 4);
    }
    // (the land has one sun: where a tile has two in it, each gets the part of it that is nearer)
    const suns = lay.suns.filter(x => x > from - 0.1 && x < from + long + 0.1).sort((a, b) => a - b);
    landBrushes();
    S.strokes = strokeSheet(S.strokes, wide, high);
    if (models.length) strokesDraw(S.strokes, scrollBytes, m, i => models[i], i => landZoom(i / (m - 1)));
    gl.enable(gl.SCISSOR_TEST);
    for (let k = 0, left = 0; k < Math.max(1, suns.length); k++) {
        const right = k + 1 < suns.length ? Math.round(((suns[k] + suns[k + 1]) / 2 - from) * high) : wide;
        gl.scissor(left, 0, right - left, high);
        landPaint(S.target, {
            rows: S.rows, strokes: S.strokes, sheet: S.sheet, mist: S.sheet, thick: 0, strong: 1, night, ink: S.ink, drift: [0, 0], water: [0, 1, 0, 0],
            sun: suns.length ? [(suns[k] - from) / long, 0.86, 0.052, 1] : [0, 0, 0.052, 0],
        });
        left = right;
    }
    gl.disable(gl.SCISSOR_TEST);
    // onto the page: without what is beyond its edges, and the right way up
    const w = tile.width, h = high, pixels = S.pixels && S.pixels.length === w * h * 4 ? S.pixels : S.pixels = new Uint8Array(w * h * 4), picture = new ImageData(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.target.fbo);
    gl.readPixels(S.edge, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let y = 0; y < h; y++) picture.data.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    tile.canvas.width = w; tile.canvas.height = h;
    const c = tile.canvas.getContext('2d');
    c.putImageData(picture, 0, 0);
    c.translate(-tile.first * lay.step * high, 0);
    scrollWrite(c, S);
    return true;
}

const scrollTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const scrollDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0'));
const scrollClock = d => [d.getHours(), d.getMinutes()].map(x => String(x).padStart(2, '0'));

// What is written on it: the time along its upper edge and, at its end, what it is, and a seal. c: a canvas to draw on, moved
// so that the land begins at 0.
function scrollWrite (c, S) {
    const { lay, high: h, piece: P } = S, second = SCROLL.RATE * lay.step * h, ink = S.night[0] ? '222, 228, 238' : '38, 34, 32', face = getComputedStyle(document.body).fontFamily;
    const type = (size, alpha, weight = 500) => { c.font = `${weight} ${(size * h).toFixed(1)}px ${face}`; c.fillStyle = `rgba(${ink}, ${alpha})`; };
    const label = second * 30 > 1.5 * h ? 30 : 60, line = Math.max(1, 0.0014 * h);
    type(0.017, 0.55);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    for (let s = 0; s <= P.seconds + 0.01; s += label / 3) {
        const named = s % label === 0;
        c.fillRect(s * second - line / 2, 0, line, (named ? 0.018 : 0.009) * h);
        if (named) c.fillText(scrollTime(s), s * second, 0.040 * h);
    }
    if (S.open) return;

    // a line written downwards: Chinese sign by sign, anything else turned on its side. Returns where it ends.
    const down = (text, x, y, size, alpha, weight, room) => {
        type(size, alpha, weight);
        if (/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(text)) {
            const signs = [...text], most = Math.floor(room / (1.16 * size));
            if (signs.length > most) signs.splice(most - 1, signs.length, '…');
            for (const sign of signs) { c.fillText(sign, x, y + 0.86 * size * h); y += 1.16 * size * h; }
            return y;
        }
        const long = c.measureText(text).width;
        if (long > room * h) { size = Math.max(0.55 * size, size * room * h / long); type(size, alpha, weight); }
        while (text.length > 4 && c.measureText(text).width > room * h) text = text.slice(0, -2).trimEnd() + '…';
        c.save();
        c.translate(x, y); c.rotate(Math.PI / 2);
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(text, 0, 0);
        const end = y + c.measureText(text).width;
        c.restore();
        return end;
    };
    const x = (lay.long + 0.36) * h, top = 0.16 * h, day = scrollDay(P.at).join('.'), clock = scrollClock(P.at).join(':');
    const end = down(P.name || day, x, top, 0.040, 0.86, 600, 0.50);
    down(`${P.name ? day : clock}  ${scrollTime(P.seconds)}`, x - 0.052 * h, top, 0.0185, 0.62, 500, 0.6);
    const a = 0.062 * h, left = x - a / 2, y = end + 0.036 * h;
    c.fillStyle = 'rgba(188, 52, 38, 0.94)';
    c.fillRect(left, y, a, a);
    c.strokeStyle = S.night[0] ? '#0b0c0f' : '#f0eada'; c.lineWidth = 0.082 * a; c.lineCap = 'round';
    c.beginPath();
    for (let k = 0; k <= 60; k++) { const turn = k / 60 * 2.6 * 2 * Math.PI, r = (0.03 + 0.33 * k / 60) * a; c.lineTo(left + a / 2 + r * Math.cos(turn), y + a / 2 + r * Math.sin(turn)); }
    c.stroke();
}

// How a piece is going to be painted, `high` pixels high at most, and what of it has to be painted (again).
// S: { piece, night, ink } and what an earlier call left in it.
function scrollPlan (S, high) {
    const P = S.piece, seconds = Math.max(P.seconds, P.done ? 0 : P.whole || 0, 1), open = !P.done;
    let speed = SCROLL.SPEED;
    while (seconds * speed > SCROLL.LENGTH) speed /= 2;
    // (phones draw nothing larger than 16 million pixels)
    if (!open) high = Math.min(high, Math.floor(Math.sqrt((isMobile() ? 16e6 : 60e6) / (SCROLL.HEAD + seconds * speed + SCROLL.TAIL))));
    const each = SCROLL.SPEED / speed, edge = Math.round(SCROLL.EDGE * SCROLL.SPEED / SCROLL.RATE * high), tile = edge * SCROLL.TILE / SCROLL.EDGE;     // whole pixels, or the tiles would not meet
    const again = !S.lay || S.high !== high || S.tile !== tile || S.each !== each || S.open !== open, before = S.lay && S.lay.tops;
    Object.assign(S, { high, edge, tile, each, open, lay: scrollLay(P, tile / SCROLL.TILE / each / high) });
    const step = S.lay.step, head = Math.ceil(SCROLL.HEAD / step), columns = head + Math.ceil(seconds * SCROLL.RATE + (open ? 0.12 : SCROLL.TAIL) / step);
    const louder = !before || S.lay.tops.some((v, i) => Math.abs(v - before[i]) > 0.07 * before[i]);
    const from = again || louder ? -1e9 : S.n - Math.ceil(0.8 / step);
    if (again) S.tiles = [];
    S.n = P.n;
    S.width = Math.ceil(columns / each * tile / SCROLL.TILE);
    for (let k = 0; k * tile < S.width; k++) {
        const t = S.tiles[k] || (S.tiles[k] = { first: k * SCROLL.TILE * each - head, canvas: document.createElement('canvas'), fresh: false }), width = Math.min(tile, S.width - k * tile);
        if (!t.width) { t.canvas.width = width; t.canvas.height = high; }
        if (t.width !== width || t.first + SCROLL.TILE * each > from) t.fresh = false;
        t.width = width;
    }
    return S;
}
// The inks: the mode's own while it plays, or else black with a breath of indigo.
function scrollStyle () {
    const own = currentTrajectory === 'SHANSHUI';
    return { night: own ? landNight() : [0, 0, 0], ink: landInk(own ? PALETTE : PRESETS.SHANSHUI._palette) };
}
function scrollRelease (S) {
    releaseTarget(S.target); releaseTarget(S.sheet); releaseTarget(S.strokes);
    if (S.rows) gl.deleteTexture(S.rows);
}
const nextFrame = () => new Promise(requestAnimationFrame);
// A piece as one picture, a canvas; of one that is still going on, what there is of it.
async function scrollPicture (P) {
    if (!P.done) { P = Object.assign(new ScrollPiece(P.name), P, { power: P.power.slice(), loud: P.loud.slice(), drops: P.drops.slice() }); P.end(); }
    const S = scrollPlan({ piece: P, ...scrollStyle() }, 1200), whole = document.createElement('canvas');
    whole.width = S.width; whole.height = S.high;
    const c = whole.getContext('2d');
    for (let k = 0; k < S.tiles.length; k++) {
        while (!scrollPaint(S, S.tiles[k])) await nextFrame();
        c.drawImage(S.tiles[k].canvas, k * S.tile, 0);
        S.tiles[k].canvas.width = 0;
        await nextFrame();
    }
    scrollRelease(S);
    return whole;
}

// ---- on the page

const scrollPart = name => document.getElementById('scroll-' + name);
function setScroll (on) {
    scrollPart('view').classList.toggle('hidden', !on);
    scrollPart('toggle').classList.toggle('active', on);
    if (scroll.view) { scrollRelease(scroll.view); scroll.view = null; }
    scrollPart('roll').textContent = '';
    if (on) scrollShow(scroll.pieces[scroll.pieces.length - 1] || null, true);
}
// Shows a piece; newest: and the next one as soon as it begins.
function scrollShow (piece, newest = false) {
    if (scroll.view) scrollRelease(scroll.view);
    scroll.view = { piece, newest, laid: 0, follow: !!piece && !piece.done && !piece.whole, ...scrollStyle() };
    scrollPart('roll').textContent = '';
    scrollPart('view').classList.toggle('night', !!scroll.view.night[0]);
    scrollPart('save').textContent = t('Save picture');
    scrollPart('save').disabled = !piece;
    scrollNote('');
    scrollList();
}
function scrollNote (text) { const el = scrollPart('note'); if (el.textContent !== text) el.textContent = text; }
function scrollList () {
    const list = scrollPart('pieces');
    list.textContent = '';
    if (scroll.pieces.length > 1) for (const P of scroll.pieces) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = P.name || scrollClock(P.at).join(':');
        b.classList.toggle('active', !!scroll.view && scroll.view.piece === P);
        b.addEventListener('click', () => scrollShow(P));
        list.appendChild(b);
    }
    scroll.listed = scroll.pieces.length;
}
// Once a frame, while it is on the page.
function scrollTend () {
    const S = scroll.view;
    if (!S) return;
    const latest = scroll.pieces[scroll.pieces.length - 1], P = S.piece, now = performance.now();
    if (latest && (!P || (S.newest && latest !== P))) { scrollShow(latest, true); return; }
    if (scroll.listed !== scroll.pieces.length) scrollList();
    if (!P) { scrollPart('info').textContent = ''; scrollNote(t('Nothing heard yet. Play some music, and it is painted from left to right as it goes by; or pick an audio file, and the whole song is painted at once.')); return; }
    if (!landReady()) { if (landPrograms.state === 'failed') scrollNote(t('This graphics card cannot paint it.')); return; }
    const strip = scrollPart('strip'), roll = scrollPart('roll');
    if (P.n && (!S.lay || S.open === P.done || (P.n !== S.n && now - S.laid > 500))) {
        const old = S.tiles;
        scrollPlan(S, Math.min(1000, Math.max(480, Math.round(strip.clientHeight * Math.min(2, window.devicePixelRatio || 1)))));
        if (S.tiles !== old) roll.textContent = '';
        for (const tile of S.tiles) if (!tile.canvas.parentNode) roll.appendChild(tile.canvas);
        S.laid = now;
    }
    if (!S.lay) return;
    // one tile in a frame, those in view first
    const scale = strip.clientHeight / S.high, seen = tile => { const k = S.tiles.indexOf(tile) * S.tile * scale; return k < strip.scrollLeft + strip.clientWidth && k + S.tile * scale > strip.scrollLeft; };
    const stale = S.tiles.filter(tile => !tile.fresh), tile = stale.find(seen) || stale[0];
    if (tile && scrollPaint(S, tile)) tile.fresh = true;
    if (S.follow) strip.scrollLeft = strip.scrollWidth;
    const info = (P.name || `${scrollDay(P.at).join('-')} ${scrollClock(P.at).join(':')}`) + ' · ' + scrollTime(P.seconds) + (P.done ? '' : ' · ' + (P.whole ? t('Reading…') : t('Listening…')));
    if (scrollPart('info').textContent !== info) scrollPart('info').textContent = info;
}
async function scrollSave () {
    const S = scroll.view, button = scrollPart('save');
    if (!S || !S.piece || !S.piece.n || button.disabled) return;
    // a phone gives it to the share sheet, from where it goes to the photos or to someone; that has to happen soon after a tap
    const share = async file => {
        try { await navigator.share({ files: [file] }); }
        catch (e) { if (e.name !== 'AbortError') { S.file = file; button.textContent = t('Ready: tap to share'); return; } }
        S.file = null; button.textContent = t('Save picture');
    };
    if (S.file) { share(S.file); return; }
    // (the web view of the Android app can neither share a picture nor download one)
    if (/; wv\)/.test(navigator.userAgent) && !navigator.canShare) { scrollNote(t('The Android app can’t save pictures yet. In the browser it works.')); return; }
    button.disabled = true; button.textContent = t('Painting…');
    try {
        const P = S.piece, picture = await scrollPicture(P), blob = await new Promise(done => picture.toBlob(done, 'image/jpeg', 0.92));
        picture.width = 0;
        if (!blob) throw new Error('no picture');
        const name = `swirl ${P.name || scrollDay(P.at).join('-') + ' ' + scrollClock(P.at).join('.')}.jpg`.replace(/[\\/:*?"<>|]/g, '_'), file = new File([blob], name, { type: 'image/jpeg' });
        button.disabled = false; button.textContent = t('Save picture');
        if (isPhoneOrTablet() && navigator.canShare && navigator.canShare({ files: [file] })) { await share(file); return; }
        const url = URL.createObjectURL(blob);
        downloadURI(name, url);
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        button.textContent = t('Saved ✓');
    } catch (e) {
        console.warn('Scroll not saved:', e);
        button.textContent = t('See console');
    }
    button.disabled = false;
    setTimeout(() => { if (!S.file) button.textContent = t('Save picture'); }, 1600);
}
function initScroll () {
    const strip = scrollPart('strip'), input = scrollPart('input');
    scrollPart('toggle').addEventListener('click', () => setScroll(!scroll.view));
    scrollPart('close').addEventListener('click', () => setScroll(false));
    scrollPart('save').addEventListener('click', scrollSave);
    scrollPart('again').addEventListener('click', () => {
        if (scroll.now) { scroll.now.end(); scroll.now = null; }
        if (scroll.view) scroll.view.newest = true;
    });
    scrollPart('file').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        scrollPart('info').textContent = file.name + ' · ' + t('Reading…');
        // (it is decoded as a whole, which would take more memory than a phone has)
        if (await playingTime(file) > SCROLL.LONGEST) { scrollNote(t('That is longer than 15 minutes. Play it instead, and it is painted as it goes by.')); return; }
        try { await scrollRead(file, piece => scrollShow(piece)); }
        catch (e) { console.warn('Scroll: file not read:', e); scrollNote(t('Couldn’t read that file.')); }
    });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && scroll.view) setScroll(false); });
    // along it: a finger, the wheel either way, or dragging it with the mouse; at its end it stays with what is still coming
    strip.addEventListener('scroll', () => { if (scroll.view && scroll.view.piece) scroll.view.follow = !scroll.view.piece.whole && strip.scrollLeft + strip.clientWidth > strip.scrollWidth - 60; }, { passive: true });
    strip.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    let held = null;
    strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { held = e.clientX + strip.scrollLeft; strip.setPointerCapture(e.pointerId); } });
    strip.addEventListener('pointermove', e => { if (held !== null) strip.scrollLeft = held - e.clientX; });
    for (const end of ['pointerup', 'pointercancel']) strip.addEventListener(end, () => { held = null; });
}

// The rigs RANDOM and MIX play (see RIGS). Those drawn round the middle of the screen go one at
// a time in a mix; the Rainbow fills the screen, so it plays alone (RANDOM) or not at all.
const SHOW_RIGS  = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE', 'BOUNCE'];
const MIX_CENTRE = ['VORTEX', 'KALEIDO', 'PULSE', 'BLINK', 'BOUNCE'];
const MIX_AROUND = ['SMOKE', 'INK', 'COMET', 'AQUA'];

// one of `list`, not one of `not`
function pickOne (list, not = []) {
    const l = list.filter(x => !not.includes(x));
    return l[Math.floor(Math.random() * l.length)];
}

// True once per kick, on the frame its strength reaches that of a solid kick (a frame or two after
// it was struck): bass notes stay below it, so counting these counts bars, not notes. `S` keeps
// which kick was counted last.
function solidKick (S, R) {
    if (R.low.strength < 0.85 || S.solid === R.low.last) return false;
    S.solid = R.low.last;
    return true;
}

// The rhythm as a rig that starts on a kick it did not hear begin should see it: just struck, at
// its full size. Everything else is the analyser's own.
function retrigger (R) {
    return Object.assign(Object.create(R), { low: Object.assign({}, R.low, { struck: true, hit: R.low.strength }) });
}
let rigRetrigger = false;   // set by autoplay when it changes the scene on a kick: the new rig gets that kick

function newLayer (name) {
    const p = PRESETS[name];
    return { name, palette: p && p._palette, S: Object.assign({ name, jets: [], strokes: [], sweeps: [] }, RIGS[name].init()) };
}

// How much more dye than it draws a mode needs with the settings in use: its own BRIGHTNESS over that of the
// mode they are from. 1, unless it plays as a layer of RANDOM or MIX, or was picked as a trajectory in the panel.
function modeGain (name) {
    return PRESETS[name] ? PRESETS[name].BRIGHTNESS / PRESETS[currentPresetName].BRIGHTNESS : 1;
}

// One rig played as a layer of another: with its own memory and in its own mode's colours, its
// dye scaled by `gain` (several layers share one picture). `onKick`: it starts on the kick being
// counted right now, and gets that kick. `follow`: the rhythm of the source it plays, when it has
// one of its own (MIX with instruments); otherwise it hears what the whole rig hears.
// Returns the curl it asked for.
function playLayer (c, layer, onKick, gain = 1, follow = null) {
    gain *= modeGain(layer.name);
    if (AUDIO.SURROUND) {
        // as the three parts of the stage, each following its share (see SURROUND)
        const colours = { ...PALETTE };
        if (layer.palette) Object.assign(PALETTE, layer.palette);
        rigCurl = playParts(c, layer, layer.name, follow || c.R, gain, onKick, follow);
        Object.assign(PALETTE, colours);
        return rigCurl;
    }
    const S = c.S, R = c.R, g = c.gain, palette = { ...PALETTE };
    const kept = follow ? { dt: c.dt, step: c.step, F: c.F, punch: c.punch, duck: c.duck, seen: c.seen } : null;
    if (follow) rigFollow(c, follow);
    c.S = layer.S; c.gain = (follow ? c.gain : g) * gain;
    if (onKick) c.R = retrigger(c.R);
    if (layer.palette) Object.assign(PALETTE, layer.palette);
    rigCurl = 0;
    RIGS[layer.name].frame(c);
    runJets(c);
    runStrokes(c);
    runSweeps(c);
    Object.assign(PALETTE, palette);
    if (kept) Object.assign(c, kept);
    c.S = S; c.R = R; c.gain = g;
    return rigCurl;
}

// MIX with instruments. Once any source has been given an effect of its own (in the Sources panel),
// every source that is playing gets a layer: its chosen effect, or for one left on AUTO the first of a
// few that suit it and are not taken yet — and each layer follows only its own source. Null while no
// source has an effect: MIX then picks its own, as before.
function mixPlan () {
    const a = window.__audio;
    if (!a || !a.sources.some(s => s.effect && s.effect !== 'AUTO')) return null;
    const live = a.sources.filter(s => !s.muted && s.rhythm);
    const used = live.map(s => s.effect).filter(e => e && e !== 'AUTO');
    return live.map(s => {
        let name = s.effect;
        if (!name || name === 'AUTO') {
            const suits = s.kind === 'midi' ? (s.rhythm.drumsSeen ? ['PULSE', 'SMOKE', 'BLINK'] : ['KALEIDO', 'INK', 'AQUA', 'BOUNCE'])
                                            : ['COMET', 'AQUA', 'VORTEX', 'INK', 'SMOKE', 'BLINK', 'KALEIDO', 'PULSE', 'BOUNCE'];
            name = suits.find(n => !used.includes(n)) || suits[0];
            used.push(name);
        }
        return { id: s.id, name, R: s.rhythm };
    });
}


// The parts of a rig's context that follow its music: how hard it pushes, how bright and how
// visible it is. A layer of MIX that follows a source of its own gets them from that source.
function rigFollow (c, R) {
    const loud = R.loudness;
    c.R = R;
    c.dt = R.dt; c.step = R.dt * 60;             // step: 1 at 60 fps, so per-frame amounts hold at any frame rate
    c.F = AUDIO.SPLAT_FORCE * (0.5 + 0.42 * loud * AUDIO.VOLUME_GAIN);
    c.gain = AUDIO.COLOR_GAIN / (1 + loud * AUDIO.VOLUME_COMPRESS);
    c.punch = AUDIO.ONSET_BURST_BASE / 3 * (1 + (loud - 0.5) * AUDIO.ONSET_BURST_GAIN / 15);
    // the bed makes room for the kick and swells back after it
    c.duck = 1 - 0.85 * Math.min(1, R.low.env);
    // how much of the scene shows: nothing in silence, all of it once the music is up
    c.seen = Math.min(1, c.level(loud) * 1.6);
}

function runRig (audio) {
    const name = currentTrajectory, rig = RIGS[name], R = rigRetrigger ? retrigger(audio.mainRhythm) : audio.mainRhythm;
    rigRetrigger = false;
    if (!rigState || rigState.name !== name) rigState = Object.assign({ name, jets: [], strokes: [], sweeps: [] }, rig.init());
    const gate = AUDIO.BAND_THRESHOLD;
    const c = {
        S: rigState,
        t: performance.now() * 0.001,
        r: config.SPLAT_RADIUS,
        aspect: canvas.width / canvas.height,
        // a sustained level, gated and shaped by the panel
        level: x => Math.pow(Math.max(0, (x - gate) / (1 - gate)), AUDIO.ENERGY_CURVE),
    };
    rigFollow(c, R);
    // With no beat to follow, a slow pulse of its own: the weight of a soft beat on the frame it
    // falls, about every `period` seconds, and 0 on every other frame.
    c.own = period => {
        if (c.R.quiet < 1.5 || c.seen < 0.05) return 0;
        if ((c.S.own -= c.dt) > 0) return 0;
        c.S.own = period * (0.85 + 0.3 * Math.random());
        return 0.35 + 0.3 * c.seen;
    };
    // the weight of a hit of this strength: accents stand out, ghost notes stay small
    c.hit = strength => Math.pow(strength, 1.5) * c.punch;
    // the part of a range's hit that arrives on this frame (a hit is called before its size is
    // known, and the rest follows within a frame or two): the parts add up to hit(strength)
    c.arrive = range => range.hit > 0 ? c.hit(range.strength) - c.hit(range.strength - range.hit) : 0;
    // dye for an energy x: soft-clipped like every other splat, `mult` times the panel's colour gain at most
    c.dye = (x, mult, h) => rigColor(softColor(x, c.gain * mult, AUDIO.COLOR_KNEE), h);
    rigCurl = 0;
    const gain = rig.plays ? 1 : modeGain(name);          // RANDOM and MIX: their layers see to it (see playLayer)
    c.gain *= gain;
    if (AUDIO.SURROUND && !rig.plays) rigCurl = playParts(c, rigState, name, R, gain);     // the same: their layers do
    else {
        rig.frame(c);
        runJets(c);
        runStrokes(c);
        runSweeps(c);
    }
    flushStamps();
}

const RIGS = {
    // ---------------------------------------------------------------- SMOKE
    // Five cannons along the floor, like the fog jets of a stage. The kick fires the big one in
    // the middle — the column is in the air at once, as tall as the hit is hard — and rocks the
    // room sideways, left on one beat, right on the next. The snare fires the outer pair and
    // blows the tops back the other way; notes puff the outer cannons in turn, hats tick the
    // inner pair.
    SMOKE: {
        init: () => ({ sway: 1, tick: 0, side: 0 }),
        frame (c) {
            const { R, S, F } = c, floor = 0.03;
            const r = c.r * Math.pow(Math.min(1, c.aspect), 2);          // on an upright screen the cannons stand closer: thinner columns
            // a shot of weight a: a column `tall` high and `wide` across, leaning to one side at the top
            const shot = (x, a, tall, wide, lean) => {
                for (let i = 0; i < 4; i++) {
                    const u = i / 3, y = floor + tall * u;
                    dotDye(x + lean * 0.04 * u * u, y, c.dye(a * (1.3 - 0.7 * u), 1.5), r * wide * (1 - 0.35 * u));
                    splatPush(x, y, lean * F * 0.3 * a * u, F * 0.9 * a * (1 - 0.4 * u), r * wide * (1 - 0.3 * u));
                }
            };
            // bed: a thread of smoke from each vent for as long as its range sounds
            for (const [x, lv] of [[0.5, R.low.level], [0.2, R.mid.level], [0.8, R.mid.level], [0.35, R.high.level], [0.65, R.high.level]]) {
                const L = c.level(lv) * c.duck;
                if (L < 0.03) continue;
                const wob = Math.sin(c.t * 1.7 + x * 9) * 0.008;
                splatPush(x + wob, floor, 0, F * 0.07 * (0.5 + L) * c.step, r * 0.9);
                dotDye(x + wob, floor, c.dye(L * 0.7, 0.12 * c.step), r * 0.8);
            }
            const low = c.arrive(R.low), mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (R.low.struck) S.sway = -S.sway;
            if (low > 0) {
                shot(0.5, low, 0.12 + 0.24 * Math.min(1.3, R.low.strength), 2.0, S.sway);
                jet(c, 0.5, floor, S.sway * F * 0.2 * low, F * 1.0 * low, c.dye(low, 0.5), r * 1.8, 0.1);
                splatPush(0.5, 0.55, S.sway * F * 0.5 * low, 0, c.r * 9);      // the room rocks
            }
            if (R.drop) {
                // the drop: every cannon fires at once
                for (const x of [0.2, 0.35, 0.65, 0.8]) {
                    shot(x, 1.2 * c.punch, 0.36, 1.6, x < 0.5 ? -1 : 1);
                    jet(c, x, floor, 0, F * 1.2 * c.punch, c.dye(1.2, 0.5), r * 1.5, 0.12);
                }
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare);
                for (const x of [0.2, 0.8]) {
                    shot(x, h, 0.14 + 0.14 * Math.min(1.3, R.snare), 1.5, x < 0.5 ? 1 : -1);
                    jet(c, x, floor, 0, F * 0.9 * h, c.dye(h, 0.4), r * 1.4, 0.08);
                }
                splatPush(0.5, 0.74, -S.sway * F * 0.7 * h, 0, c.r * 9);       // and the tops blow back
            }
            if (R.mid.struck) S.side++;
            if (mid > 0) shot((S.side % 2) ? 0.8 : 0.2, mid * 0.6, 0.14, 1.1, 0);
            if (R.high.struck) S.tick++;
            if (high > 0) shot((S.tick % 2) ? 0.65 : 0.35, high * 0.6, 0.1, 0.55, 0);
            rigCurl = 6 * c.level(R.high.level) + 8 * R.high.env;        // cymbals make the smoke curl
        },
    },

    // ---------------------------------------------------------------- INK
    // The music writes, in ink on wet paper. A brush travels along the top of the page at the
    // speed of the song — eight beats from one side to the other, then back to the start —
    // and every drum is a stroke made where the brush is: a kick a full downstroke, a bass
    // note a short one, a note a dot, a hat a speck beside it. So the row of strokes on the
    // page is the last bars written out, evenly spaced when the beat is steady, the newest
    // sharp and the older ones already bleeding into the water. A snare is a slash drawn in
    // from the side, straight across them.
    INK: {
        init: () => ({ pen: 0, pend: 0, wait: 0, solid: false, at: 0.5, hue: 0.5, m: 0, dab: 0.5 }),
        frame (c) {
            const { R, S, F, r } = c, top = 0.985;
            let T = R.kickEvery;                                         // the beat, folded into a walking pace
            while (T > 0.75) T /= 2;
            while (T < 0.33) T *= 2;
            if (c.level(R.loudness) > 0.02) S.pen = (S.pen + c.dt / ((c.aspect >= 1 ? 8 : 4) * T)) % 1;
            const x = 0.06 + 0.88 * S.pen;

            // a thread of ink runs from the brush for as long as the music sustains
            const L = c.level(Math.max(R.mid.level, R.low.level * 0.8)) * c.duck;
            if (L > 0.03) {
                splatPush(x, top, 0, -F * 0.06 * L * c.step, r * 0.5);
                dotDye(x, top, c.dye(L * 0.8, 0.3 * c.step, 0.5), r * 0.3);
            }
            // A low hit is a full downstroke if it is solid and a short one if it is not. It is called
            // before its size is known, so a small one waits a moment to see whether it grows.
            const low = c.arrive(R.low);
            if (R.low.struck) { S.solid = false; S.pend = 0; S.wait = 0.07; S.at = x; S.hue = 0.35 + 0.3 * Math.random(); }
            if (S.solid || S.wait > 0) {
                S.pend += low;
                if (!S.solid && R.low.strength >= 0.7) { S.solid = true; S.wait = 0; }
                if (S.solid) {
                    if (S.pend > 0) {
                        dotDye(S.at, top - 0.035, c.dye(S.pend * 1.3, 2.0, S.hue), r * 1.2);        // the brush lands, then travels
                        stroke(c, S.at, top, S.at + (Math.random() - 0.5) * 0.02, top - 0.2 - 0.3 * Math.min(1.3, R.low.strength), c.dye(S.pend * 1.3, 0.65, S.hue), r * 0.8, F * 1.1 * S.pend, 0.07);
                        S.pend = 0;
                    }
                } else if ((S.wait -= c.dt) <= 0) {
                    stroke(c, S.at, top, S.at, top - 0.1 - 0.12 * R.low.strength, c.dye(S.pend * 1.3, 0.6, S.hue), r * 0.35, F * 0.6 * S.pend, 0.1);
                    S.pend = 0;
                }
            }
            if (R.drop) {
                // the drop: four more downstrokes at once, and two slashes cross the page
                for (const dx of [0.2, 0.4, 0.6, 0.8]) {
                    const at = 0.06 + 0.88 * ((S.pen + dx) % 1);
                    stroke(c, at, top, at, top - 0.55, c.dye(1.4, 0.6, Math.random()), r * 0.7, F * 1.0 * c.punch, 0.14);
                }
                for (const side of [-1, 1]) stroke(c, 0.5 - side * 0.47, 0.5 + side * 0.14, 0.5 + side * 0.3, 0.5 - side * 0.1, c.dye(1.3, 0.75, 0.7), r * 0.8, F * 1.4 * c.punch, 0.16);
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), left = (S.m++ % 2) === 0, y = 0.3 + 0.4 * ((S.m * 0.381966) % 1);
                const x0 = left ? 0.03 : 0.97, x1 = x0 + (left ? 1 : -1) * (0.26 + 0.24 * Math.min(1.3, R.snare));
                stroke(c, x0, y, x1, y + (Math.random() - 0.5) * 0.14, c.dye(h * 1.2, 0.5, 0.7), r * 0.6, F * 1.0 * h, 0.08);
            }
            const mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (R.mid.struck) S.dab = x;
            if (mid > 0) {
                dotDye(S.dab, top - 0.02, c.dye(mid, 2.2, 0.3 + 0.4 * Math.random()), r * 0.3);
                splatPush(S.dab, top - 0.02, 0, -F * 0.5 * mid, r * 0.4);
            }
            if (high > 0) dotDye(x + (Math.random() - 0.5) * 0.08, top - 0.03 - 0.07 * Math.random(), c.dye(high, 2.2), r * 0.16);
            rigCurl = 5 * R.high.env;
        },
    },

    // ---------------------------------------------------------------- RAINBOW
    // Light and a prism. Every kick raises a rainbow: seven bands, red outside and violet inside,
    // that rise from below the floor as one wave and leave a glow of colour that the air carries
    // off. The bow rises on the left on one beat and on the right on the next. A snare is a beam
    // of white light that crosses into the picture and splits into a fan of colours where it
    // meets the prism; a note is a bead of the next colour of the spectrum, a hat a glint. With
    // nothing striking, colour rises from the floor in the order of the spectrum.
    RAINBOW: {
        init: () => ({ bows: [], side: 0, beam: 0, k: 0, hue: 0 }),
        frame (c) {
            const { R, S, F, r } = c, BANDS = 7;
            const hueOf = i => 0.8 * i / (BANDS - 1);                    // red .. violet
            const bow = (x, amp, reach, life, wake, delay = 0, flip = false) => {
                const out = [];
                for (let i = 0; i < BANDS; i++) {
                    const p = { x, y: -0.18, base: 0.5 - 0.036 * i, amp, reach, life, thick: 0.06, glow: 2.0, wake, hue: hueOf(flip ? BANDS - 1 - i : i), age: -delay, last: 0, rad: 0 };
                    S.bows.push(p); out.push(p);
                }
                while (S.bows.length > 4 * BANDS) S.bows.shift();
                return out;
            };
            // bed: the spectrum rises from the floor for as long as the music sustains
            const L = c.level(Math.max(R.mid.level, R.low.level * 0.8)) * c.duck;
            if (L > 0.03) {
                for (let i = 0; i < BANDS; i++) {
                    const x = 0.08 + 0.84 * i / (BANDS - 1) + Math.sin(c.t * 0.9 + i * 1.3) * 0.02;
                    splatPush(x, 0.02, 0, F * 0.04 * (0.5 + L) * c.step, r * 0.8);
                    dotDye(x, 0.02, c.dye(L * 0.6, 0.03 * c.step, hueOf(i)), r * 0.5);
                }
            }
            const low = c.arrive(R.low);
            if (R.low.struck) { S.side = 1 - S.side; S.kick = bow(S.side ? 0.6 : 0.4, 0, 0.3, 0.8, 0.08); }
            if (low > 0 && S.kick) {
                const s = Math.min(1.3, R.low.strength), beat = R.kickJitter < 0.15 ? R.kickEvery : 0.55;
                for (const p of S.kick) { p.amp += low * 0.75; p.reach = 0.12 + 0.3 * s; p.life = Math.min(1.2, Math.max(0.55, 1.4 * beat)); }
                // the bow lifts the air with it, and the colour it leaves billows
                for (let i = 0; i < 5; i++) {
                    const a = Math.PI * (0.25 + 0.125 * i), x = S.kick[0].x + Math.cos(a) * 0.62 / c.aspect, y = -0.18 + Math.sin(a) * 0.62;
                    if (y > 0) splatPush(x, y, Math.cos(a) * F * 0.2 * low, Math.sin(a) * F * 0.2 * low, r * 2.5);
                }
            }
            if (R.drop) {
                // the drop: a double rainbow, the second one wider and with its colours the other way round
                bow(0.5, 1.4 * c.punch, 0.45, 1.4, 0.3);
                bow(0.5, 0.8 * c.punch, 0.62, 1.6, 0.3, 0.1, true);
            }
            const beam = (h, left) => {
                const y0 = 0.45 + 0.3 * ((S.beam * 0.618034) % 1), px = left ? 0.4 : 0.6, py = y0 - 0.04;
                stroke(c, left ? -0.02 : 1.02, y0, px, py, c.dye(h * 0.8, 0.25, 0), r * 0.25, F * 0.3 * h, 0.06);
                for (let i = 0; i < BANDS; i++) {
                    const a = -0.32 + 0.09 * i, d = left ? 1 : -1;
                    stroke(c, px, py, px + d * Math.cos(a) * 0.7 / c.aspect, py + Math.sin(a) * 0.7, c.dye(h, 0.22, hueOf(i)), r * 0.3, F * 0.25 * h, 0.12);
                }
                dotDye(px, py, c.dye(h * 1.2, 1.2, 0.15), r * 0.6);
            };
            if (R.snare > 0) beam(c.hit(R.snare), (S.beam++ % 2) === 0);
            if (R.drop) { beam(1.2 * c.punch, true); beam(1.2 * c.punch, false); }
            const mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (R.mid.struck) { const [hx, hy] = halton(S.k++); S.note = [0.08 + 0.84 * hx, 0.3 + 0.6 * hy]; S.hue = (S.hue + 1) % BANDS; }
            if (mid > 0 && S.note) {
                dotDye(S.note[0], S.note[1], c.dye(mid * 1.1, 1.4, hueOf(S.hue)), r * 0.35);
                splatPush(S.note[0], S.note[1], 0, F * 0.3 * mid, r * 0.6);
            }
            if (high > 0) dotDye(Math.random(), 0.2 + 0.75 * Math.random(), c.dye(high, 2.2, Math.random() * 0.8), r * 0.14);
            runRipples(c, S.bows);
            rigCurl = 4 * R.high.env;
        },
    },

    // ---------------------------------------------------------------- AQUA
    // A handful of jellyfish that swim the way jellyfish do: a contraction, a glide. They all
    // contract on the kick, so the whole swarm lifts in time and sinks back between the beats;
    // a snare makes them flash and lean the other way; hats are plankton lighting up around
    // them. With no beat to follow they keep their own slow pulse.
    AQUA: {
        init () {
            const n = viewAspect() > 1 ? 5 : 3, jellies = [];
            for (let i = 0; i < n; i++) {
                const x = 0.1 + 0.8 * (i + 0.5) / n + (Math.random() - 0.5) * 0.05, y = 0.2 + 0.4 * ((i * 0.618034 + 0.3) % 1);
                jellies.push({
                    x, y, homeX: x, homeY: y,                // where it rests: the beat lifts it from there, and it sinks back
                    vx: 0, vy: 0, size: 0.85 + 0.45 * Math.random(), hue: (i + Math.random()) / n,
                    lean: (Math.random() - 0.5) * 0.7, tilt: 0, pulse: 0, flash: 0, own: Math.random() * 1.1, sway: Math.random() * 6,
                });
            }
            return { jellies, dir: 1, turn: 0, halos: [] };
        },
        frame (c) {
            const { R, S, F, r } = c, seen = Math.min(1, c.level(R.loudness) * 1.6);
            const beat = c.arrive(R.low);
            const snare = R.snare > 0 ? c.hit(R.snare) : 0;
            if (snare > 0) S.dir = -S.dir;
            const note = !snare && R.mid.struck ? S.jellies[S.turn++ % S.jellies.length] : null;
            for (const j of S.jellies) {
                let kick = beat;
                if (R.quiet > 0.9 && seen > 0.05) {                       // no beat: its own slow pulse
                    j.own -= c.dt;
                    if (j.own <= 0) { kick = 0.4 + 0.35 * seen; j.own = 1.0 + 0.5 * Math.random(); }
                }
                if (note === j) { kick = Math.max(kick, 0.4 * c.hit(R.mid.strength)); j.flash = Math.max(j.flash, 0.6 * R.mid.strength); }
                const R0 = 0.07 * j.size;                                 // bell radius, in screen heights
                const ux = Math.sin(j.tilt), uy = Math.cos(j.tilt);       // the way it points
                if (kick > 0) {
                    j.pulse = Math.min(1.25, j.pulse + kick);
                    j.vy += 0.2 * kick / j.size * uy; j.vx += 0.2 * kick / j.size * ux / c.aspect;
                    // the water it throws behind itself, which draws its tentacles out
                    // (lit, so every stroke is a flare under the bell that stretches into the tail)
                    splatPush(j.x - ux * R0 * 1.2 / c.aspect, j.y - uy * R0 * 1.2, -ux * F * 0.55 * kick, -uy * F * 0.55 * kick, r * 0.9 * j.size);
                    dotDye(j.x - ux * R0 * 1.1 / c.aspect, j.y - uy * R0 * 1.1, c.dye(kick * seen, 1.6, j.hue + 0.08), r * 0.45 * j.size);
                    // and a halo of light that leaves the bell with every solid stroke
                    if (kick >= 0.35 && S.halos.length < 16) S.halos.push({ x: j.x, y: j.y, hue: j.hue, amp: 0.8 * Math.min(1.3, kick), reach: 0.15 * j.size, life: 0.45, age: 0 });
                }
                if (snare > 0) { j.flash = Math.max(j.flash, snare); j.lean = S.dir * (0.25 + 0.45 * Math.random()); }
                j.tilt += (j.lean * 0.6 - j.tilt) * (1 - Math.exp(-c.dt / 0.35));
                // each stroke lifts it; in between it sinks back towards the depth it lives at
                j.vy = (j.vy - 3.0 * (j.y - j.homeY) * c.dt) * Math.exp(-c.dt / 0.36);
                j.vx = (j.vx - 1.0 * (j.x - j.homeX) * c.dt) * Math.exp(-c.dt / 0.36);
                j.x = Math.min(0.96, Math.max(0.04, j.x + j.vx * c.dt)); j.y = Math.min(0.94, j.y + j.vy * c.dt);
                j.pulse *= Math.exp(-c.dt / 0.22); j.flash *= Math.exp(-c.dt / 0.25);
                const glow = (0.2 + 1.1 * Math.min(1, j.pulse) + 0.8 * j.flash) * seen;
                if (glow < 0.01) continue;
                const sway = Math.sin(c.t * 2.2 + j.sway) * 0.25;
                bellDye(j.x, j.y, R0, Math.min(1, j.pulse), ux, uy, sway, c.dye(glow, 0.32 * c.step, j.hue + 0.12 * j.flash));
                // a snare is a flash: the whole bell at once, a shade off its own colour
                if (snare > 0) bellDye(j.x, j.y, R0, Math.min(1, j.pulse), ux, uy, sway, c.dye(snare * seen, 1.6, j.hue + 0.15));
            }
            const high = c.arrive(R.high);
            if (high > 0) dotDye(Math.random(), Math.random(), c.dye(high * 0.9, 2.0), r * 0.16);
            if (R.drop) {
                // the drop: the whole swarm flashes, each sends out a wide ring, the water fills with plankton
                for (const j of S.jellies) {
                    j.flash = Math.max(j.flash, 1.3);
                    S.halos.push({ x: j.x, y: j.y, hue: j.hue, amp: 1.2 * c.punch, reach: 0.32, life: 0.9, age: 0 });
                }
                for (let i = 0; i < 14; i++) dotDye(Math.random(), Math.random(), c.dye(1.2, 2.2), r * 0.16);
            }
            for (let i = S.halos.length - 1; i >= 0; i--) {
                const p = S.halos[i];
                p.age += c.dt;
                const u = p.age / p.life;
                if (u >= 1) { S.halos.splice(i, 1); continue; }
                ringDye(p.x, p.y, 0.02 + p.reach * (1 - Math.pow(1 - u, 1.7)), c.dye(p.amp * Math.pow(1 - u, 1.3) * seen, 0.8 * c.step, p.hue), r * 0.05, 0.022, RING_RIPPLE);
            }
        },
    },

    // ---------------------------------------------------------------- BLINK
    // Rain on still water. Every hit is a drop into a pond (see WATER): it pushes the water down
    // where it lands, the dip springs back, and the rings it sends out spread at the pace of
    // water, pass through the rings of the other drops and fade. A kick or a bass note is a heavy
    // drop at one spot, a snare a lighter one at its mirror image across the centre, so two trains
    // of rings march outward and through each other; the pair turns slowly. A note is a small
    // drop somewhere else, a hat a droplet. Where a drop lands there is a spark of light: the
    // splash, in the drop's colour.
    // The heavier the drop, the wider its dip, the slower the middle bobs and the further apart its
    // rings are — and the longer they last.
    // (On a GPU without the pond's shaders: rings of dye that travel, as before — see `rings`.)
    BLINK: {
        init: () => ({ ripples: [], k: 0, kick: [], shock: null, note: null, tick: null, heavy: null }),
        frame (c) {
            if (!waterReady()) { this.rings(c); return; }
            const { R, S, r } = c;
            // Sizes: the part of the screen this is drawn in is a model of the pond, as much smaller as its
            // short side is (m); a drop, its rings and the time they take are scaled with it.
            const k = Math.min(1, c.aspect), m = k / Math.min(1, canvas.width / canvas.height);
            const fall = (x, y, wide, depth, pitch, ring) => {
                const d = waterDrop(x, y, wide * k, depth * m, pitch / m, ring * m);
                d.unit = m * (stageView ? stageView.s : 1);
                return d;
            };
            const spark = (x, y, a, size, hue) => dotDye(x, y, c.dye(a, 2.2, hue), r * size);
            pond();
            const th = c.t * 0.21, fx = Math.cos(th) * 0.17 / c.aspect, fy = Math.sin(th) * 0.17;
            const low = c.arrive(R.low), mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (R.low.struck) {
                const s = Math.min(1.3, R.low.strength);
                S.heavy = fall(0.5 + fx, 0.5 + fy, 0.019 + 0.004 * s, 0, 7.5 - 1.2 * s, 0.24 + 0.07 * s);
                S.heavy.hue = Math.random();
            }
            if (low > 0 && S.heavy) {
                // the hit shows its size over a frame or two, and the drop is as heavy
                S.heavy.depth += low * 1.0 * S.heavy.unit;
                spark(0.5 + fx, 0.5 + fy, low * 0.7, 0.22 + 0.25 * Math.min(1.3, R.low.strength), S.heavy.hue);
            }
            if (R.drop) {
                // the drop: a stone into the pond — one swell across it — and a shower around
                fall(0.5, 0.5, 0.05, 2.2 * c.punch, 3.2, 0.5);
                spark(0.5, 0.5, 0.9 * c.punch, 0.9, 0.5);
                for (let i = 0; i < 8; i++) {
                    const x = Math.random(), y = Math.random();
                    fall(x, y, 0.009, 0.45, 13, 0.14); spark(x, y, 0.5, 0.16);
                }
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), hue = Math.random();
                fall(0.5 - fx, 0.5 - fy, 0.016, h * 0.85, 8.5, 0.22);
                spark(0.5 - fx, 0.5 - fy, h * 0.7, 0.4, hue);
            }
            if (R.mid.struck) {
                const [hx, hy] = halton(S.k++);
                S.note = fall(0.1 + 0.8 * hx, 0.12 + 0.76 * hy, 0.012, 0, 11, 0.17);
                S.note.hue = Math.random();
            }
            if (mid > 0 && S.note) {
                S.note.depth += mid * 0.6 * S.note.unit;
                spark(S.note.x0, S.note.y0, mid * 0.7, 0.3, S.note.hue);
            }
            if (R.high.struck) {
                S.tick = fall(Math.random(), Math.random(), 0.0085, 0, 15, 0.12);
                S.tick.hue = Math.random();
            }
            if (high > 0 && S.tick) {
                S.tick.depth += high * 0.45 * S.tick.unit;
                spark(S.tick.x0, S.tick.y0, high * 0.7, 0.16, S.tick.hue);
            }
            // a drizzle for music that sustains without striking
            const calm = c.level(R.loudness) * Math.max(0, 1 - R.high.env - R.mid.env);
            if (Math.random() < calm * 2.2 * c.dt) {
                const x = Math.random(), y = Math.random();
                fall(x, y, 0.009, 0.25 + 0.2 * calm, 13, 0.14); spark(x, y, 0.4, 0.16);
            }
        },
        // Without a pond: every hit is a flash where it lands and a ring of dye that leaves at speed and
        // slows as it spreads. (A ring really travels: see ripple().)
        rings (c) {
            const { R, S, r } = c;
            const ring = (x, y, amp, reach, life, thick, glow, wake, hue, delay = 0) => ripple(S.ripples, x, y, amp, reach, life, thick, glow, wake, hue, delay);
            const flash = (x, y, a, size, hue) => dotDye(x, y, c.dye(a, 2.6, hue), r * size);
            const th = c.t * 0.21, fx = Math.cos(th) * 0.17 / c.aspect, fy = Math.sin(th) * 0.17;
            const low = c.arrive(R.low), mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (R.low.struck) {
                // a drop and the two smaller waves that follow it out
                const x = 0.5 + fx, y = 0.5 + fy, hue = Math.random();
                S.kick = [ring(x, y, 0, 0, 1, 0.09, 2.2, 0.14, hue), ring(x, y, 0, 0, 1, 0.07, 2.2, 0, hue, 0.075), ring(x, y, 0, 0, 1, 0.06, 2.2, 0, hue, 0.15)];
                S.shock = null;
            }
            if (low > 0 && S.kick.length) {
                // the hit shows its size over a frame or two, and the ripple grows with it
                const s = Math.min(1.3, R.low.strength), beat = R.kickJitter < 0.15 ? R.kickEvery : 0.55;
                S.kick.forEach((p, i) => {
                    if (i === 0 || s >= 0.7) p.amp += low * [1, 0.5, 0.25][i];          // only a solid hit is followed out
                    p.reach = 0.2 + 0.42 * s * s;
                    p.life = Math.min(1.1, Math.max(0.5, 1.25 * beat)) * (0.6 + 0.4 * s);
                });
                flash(S.kick[0].x, S.kick[0].y, low * 1.3, 0.5 + 1.7 * s, S.kick[0].hue);
                // a solid one also throws a splash: a thin ring that is gone almost as soon as it is seen
                if (s >= 0.7 && !S.shock) S.shock = ring(S.kick[0].x, S.kick[0].y, 0, 0.3, 0.16, 0.04, 2.6, 0, S.kick[0].hue);
                if (S.shock) { S.shock.amp += low * 1.2; S.shock.reach = 0.22 + 0.2 * s; }
            }
            if (R.drop) {
                // the drop: one swell across the whole pond, and a shower around it
                flash(0.5, 0.5, 1.5 * c.punch, 4, 0.5);
                for (let i = 0; i < 3; i++) ring(0.5, 0.5, 1.6 * c.punch / (1 + i), 1.0, 1.5, 0.12 - 0.02 * i, 2.4, i ? 0 : 0.2, 0.5, i * 0.09);
                for (let i = 0; i < 8; i++) {
                    const x = Math.random(), y = Math.random();
                    flash(x, y, 0.9, 0.3); ring(x, y, 0.8, 0.07, 0.35, 0.04, 1.4, 0, Math.random());
                }
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), s = Math.min(1.3, R.snare), hue = Math.random();
                flash(0.5 - fx, 0.5 - fy, h * 1.3, 1.5, hue);
                ring(0.5 - fx, 0.5 - fy, h * 1.2, 0.14 + 0.22 * s, 0.5, 0.055, 2.6, 0.08, hue);
                ring(0.5 - fx, 0.5 - fy, h * 0.5, 0.14 + 0.22 * s, 0.5, 0.045, 2.6, 0, hue, 0.06);
            }
            if (R.mid.struck) {
                const [hx, hy] = halton(S.k++);
                S.note = ring(0.1 + 0.8 * hx, 0.12 + 0.76 * hy, 0, 0.1, 0.4, 0.045, 1.4, 0, Math.random());
            }
            if (mid > 0 && S.note) { S.note.amp += mid * 0.9; flash(S.note.x, S.note.y, mid * 0.9, 0.4, S.note.hue); }
            if (R.high.struck) S.tick = ring(Math.random(), Math.random(), 0, 0.035, 0.22, 0.035, 1.2, 0, Math.random());
            if (high > 0 && S.tick) { S.tick.amp += high * 0.8; flash(S.tick.x, S.tick.y, high, 0.2, S.tick.hue); }
            // a drizzle for music that sustains without striking
            const calm = c.level(R.loudness) * Math.max(0, 1 - R.high.env - R.mid.env);
            if (Math.random() < calm * 2.2 * c.dt) {
                const x = Math.random(), y = Math.random();
                flash(x, y, 0.5, 0.2); ring(x, y, 0.4 + 0.3 * calm, 0.07, 0.45, 0.04, 1.2, 0, Math.random());
            }
            runRipples(c, S.ripples);
        },
    },

    // ---------------------------------------------------------------- VORTEX
    // A whirlpool, or a spiral galaxy. Every kick lays a new arm from the rim to the core, makes
    // the core beat and spins the water up; the turning water winds the arms in, so the tighter
    // an arm is wound, the more beats ago it was laid. The arms of one bar stand a quarter turn
    // apart. A snare makes the core flare and whips the outer water round; notes are knots of
    // light and hats are stars, and they get wound in like everything else. The sustained sound
    // keeps it turning.
    VORTEX: {
        init: () => ({ k: 0, base: Math.random() * 6.2832, arm: null, a0: 1, star: null, own: 0 }),
        frame (c) {
            const { R, S, F, r } = c, k = Math.min(1, c.aspect);
            const at = (rho, th) => [0.5 + rho * k * Math.cos(th) / c.aspect, 0.5 + rho * k * Math.sin(th)];
            // Turn the water, anticlockwise: eight pushes round a small ring. Driven at the core, the flow
            // round it falls off the way a whirlpool's does, fast inside and slow outside, and that
            // difference is what winds the arms into a spiral.
            const spin = (a, rho) => {
                for (let i = 0; i < 8; i++) {
                    const th = i * Math.PI / 4, [x, y] = at(rho, th);
                    splatPush(x, y, -Math.sin(th) * a, Math.cos(th) * a, r * 1.2);
                }
            };
            // an arm: a spiral drawn fast from radius rho0 to near the core, winding `wind` radians on the way
            const arm = (th0, a, hue, rho0, wind, width, life) =>
                sweep(c, u => at(rho0 * Math.pow(0.12, u), th0 + wind * u), c.dye(a, 1.6, hue), r * width, F * 0.15 * a, life);
            const L = c.level(Math.max(R.low.level, R.mid.level));
            if (L > 0.03) {
                spin(F * 0.015 * L * c.step, 0.07);
                const [x, y] = at(0.42, c.t * 0.6);                      // dust drawn in from the rim shows the water turning
                dotDye(x, y, c.dye(L * 0.6, 0.12 * c.step, 0.5 + 0.4 * Math.sin(c.t * 0.13)), r * 0.3);
            }
            const low = c.arrive(R.low), own = c.own(1.8);
            if (R.low.struck || own) {
                S.k++;
                const a = R.low.struck ? c.hit(R.low.strength) : own, s = R.low.struck ? Math.min(1.3, R.low.strength) : 0.5;
                const m = arm(S.base + S.k * Math.PI / 2, a, (S.k * 0.618034) % 1, 0.32 + 0.12 * s, 2.4, 0.11 + 0.05 * s, 0.15);
                if (R.low.struck) { S.arm = m; S.a0 = a; } else spin(F * 0.3 * own, 0.07);
            } else if (R.low.hit > 0 && S.arm) S.arm.amp = c.hit(R.low.strength) / S.a0;
            if (low > 0) {
                spin(F * 0.18 * low, 0.07);
                dotDye(0.5, 0.5, c.dye(low * 1.2, 2.4, (S.k * 0.618034) % 1), r * (0.5 + 0.4 * Math.min(1.3, R.low.strength)));   // the core beats
            }
            if (R.drop) {
                // the drop: a new galaxy, four arms at once, and the core goes off
                for (let j = 0; j < 4; j++) arm(S.base + S.k * Math.PI / 2 + j * Math.PI / 2, 1.2 * c.punch, (j * 0.25 + 0.1) % 1, 0.46, 2.4, 0.3, 0.18);
                dotDye(0.5, 0.5, c.dye(1.5 * c.punch, 2.4, 0.5), r * 1.2);
                spin(F * 0.3 * c.punch, 0.07);
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), s = Math.min(1.3, R.snare), hue = Math.random();
                dotDye(0.5, 0.5, c.dye(h * 1.3, 2.6, hue), r * (0.6 + 0.4 * s));
                spin(F * 0.25 * h, 0.26);                                          // and the outer water is whipped round
            } else if (R.mid.struck) {
                const [x, y] = at(0.1 + 0.25 * Math.random(), Math.random() * 6.2832);      // a knot of light, soon wound in
                dotDye(x, y, c.dye(0.6 * c.hit(R.mid.strength), 1.8, Math.random()), r * 0.16);
            }
            const high = c.arrive(R.high);
            if (R.high.struck) S.star = at(0.08 + 0.36 * Math.random(), Math.random() * 6.2832);
            if (high > 0 && S.star) dotDye(S.star[0], S.star[1], c.dye(high, 2.4, Math.random()), r * 0.1);
        },
    },

    // ---------------------------------------------------------------- KALEIDO
    // A mandala drawn ring by ring, with the symmetry of a kaleidoscope: every mark is made
    // twelve times, six turns and their mirror images. Each kick opens a ring of petals a step
    // further out than the last — four kicks, four rings, from the centre to the rim — then
    // it starts again at the centre while the old rings fade, and each ring takes the next
    // colour. A snare folds a ring of petals inward between them; notes set beads on the
    // spokes; hats glitter at the rim.
    KALEIDO: {
        init: () => ({ k: -1, n: 0, q: 0, hue: Math.random(), ripples: [], own: 0 }),
        frame (c) {
            const { R, S, F, r } = c, k = Math.min(1, c.aspect);
            // every mark twelve times: at radius rho (screen heights) and angle th from the centre, turned
            // six times and mirrored. fn(x, y, ux, uy, vx, vy): (ux, uy) points outward, (vx, vy) along
            // the circle, away from the spoke the mirror runs along (th = 0: on the spokes, six marks).
            const twelve = (rho, th, fn) => {
                for (let j = 0; j < 6; j++) for (const s of th ? [1, -1] : [1]) {
                    const a = s * th + j * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a);
                    fn(0.5 + rho * k * ca / c.aspect, 0.5 + rho * k * sa, ca, sa, -s * sa, s * ca);
                }
            };
            // a ring of petals: jets pushing out (out > 0) or in, and splaying away from the spokes (side > 0)
            const petals = (rho, th, a, hue, out, side, width, reach = 1) => twelve(rho, th, (x, y, ux, uy, vx, vy) =>
                jet(c, x, y, (ux * out + vx * side) * F * 0.7 * a * reach, (uy * out + vy * side) * F * 0.7 * a * reach, c.dye(a, 0.6, hue), r * width, 0.1));
            // ring i of four, from the centre out: the further out, the further its petals reach
            const ring = (i, a, s) => petals(0.07 + 0.1 * i, 0.12 + 0.07 * i, a, S.hue + 0.11 * i, 1, 0.45, (0.2 + 0.05 * i) * (0.8 + 0.3 * s), 0.3 + 0.24 * i);
            // bed: a fountain at the centre, as strong as the music sustains
            const L = c.level(Math.max(R.low.level, R.mid.level)) * c.duck;
            if (L > 0.03) twelve(0.02, 0, (x, y, ux, uy) => {
                splatPush(x, y, ux * F * 0.03 * L * c.step, uy * F * 0.03 * L * c.step, r * 0.5);
                dotDye(x, y, c.dye(L * 0.6, 0.04 * c.step, S.hue + 0.5), r * 0.3);
            });
            const own = c.own(1.6);
            if (R.low.struck || own) {
                if (++S.k % 4 === 0) S.hue += 0.07;
                ring(S.k % 4, R.low.struck ? c.hit(R.low.strength) : own, R.low.struck ? Math.min(1.3, R.low.strength) : 0.5);
            }
            if (R.drop) {
                // the drop: the whole mandala at once
                for (let i = 0; i < 4; i++) ring(i, 1.2 * c.punch, 1);
                dotDye(0.5, 0.5, c.dye(1.5 * c.punch, 2.4, S.hue), r * 1.4);
                ripple(S.ripples, 0.5, 0.5, 1.4 * c.punch, 0.6 * k, 0.9, 0.08, 2.4, 0.15, S.hue);
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare);
                petals(0.33, Math.PI / 6 - 0.1, h * 0.9, S.hue + 0.5, -0.8, -0.35, 0.3);
                dotDye(0.5, 0.5, c.dye(h, 1.8, S.hue + 0.5), r * 0.8);
                ripple(S.ripples, 0.5, 0.5, h * 0.8, 0.42 * k, 0.45, 0.05, 2.0, 0.08, S.hue + 0.5);
            } else if (R.mid.struck) {
                const h = 0.6 * c.hit(R.mid.strength), rho = 0.1 + 0.28 * ((S.n++ * 0.618034) % 1);
                twelve(rho, 0, (x, y) => dotDye(x, y, c.dye(h, 1.6, S.hue + 0.3), r * 0.2));
            }
            const high = c.arrive(R.high);
            if (R.high.struck) S.q++;
            if (high > 0) twelve(0.44, 0.04 + (S.q * 0.23) % 0.44, (x, y) => dotDye(x, y, c.dye(high, 2.2, S.hue + 0.6), r * 0.1));
            runRipples(c, S.ripples);
        },
    },

    // ---------------------------------------------------------------- COMET
    // A meteor shower. Every streak flies away from one point beyond the top-left corner, the
    // way all the meteors of a real shower seem to come from one place in the sky. A kick is a
    // bright meteor, and each kick takes the next lane down, so a bar of kicks sweeps across
    // the sky; a snare is a meteor that bursts at the end of its flight; notes are fainter
    // meteors, hats short sparks. The drop is a storm, with a fireball through the middle.
    COMET: {
        init: () => ({ k: 0, n: 0, kick: null, a0: 1, own: 0 }),
        frame (c) {
            const { R, S, F, r } = c;
            const rx = -0.12 * Math.max(1, c.aspect), ry = 1.12;       // the radiant, in screen heights from the bottom-left corner
            const A0 = Math.atan2(0.92 - ry, c.aspect - rx), A1 = Math.atan2(0.08 - ry, 0.04 - rx);
            // a meteor in lane f (0 = below the top-right corner .. 1 = the bottom-left), its head
            // `start` screen heights past where the lane enters the screen; end(x, y, ux, uy) once it is over
            const meteor = (f, a, start, len, width, life, hue, end) => {
                const ang = A0 + (A1 - A0) * f, ux = Math.cos(ang), uy = Math.sin(ang);
                const d0 = Math.max(-rx / ux, (ry - 1) / -uy, 0) + start, x0 = rx + ux * d0, y0 = ry + uy * d0;
                return sweep(c, u => [(x0 + ux * len * u) / c.aspect, y0 + uy * len * u], c.dye(a, 1.0, hue), r * width, F * 0.06 * a, life,
                             end && (() => end((x0 + ux * len) / c.aspect, y0 + uy * len)), 1.5);
            };
            // bed: the sky twinkles as long as there is music
            const L = c.level(R.loudness) * c.duck;
            if (Math.random() < L * 5 * c.dt) dotDye(Math.random(), 0.1 + 0.85 * Math.random(), c.dye(0.3 + 0.4 * L, 1.0, Math.random()), r * 0.07);
            const own = c.own(1.5);
            if (R.low.struck || own) {
                const a = R.low.struck ? c.hit(R.low.strength) : own, s = R.low.struck ? Math.min(1.3, R.low.strength) : 0.5;
                const m = meteor(0.12 + 0.25 * (S.k++ % 4), a, 0.05 + 0.15 * Math.random(), 0.35 + 0.4 * s, 0.12 + 0.06 * s, 0.2, 0.3 + 0.4 * Math.random());
                if (R.low.struck) { S.kick = m; S.a0 = a; }
            } else if (R.low.hit > 0 && S.kick) S.kick.amp = c.hit(R.low.strength) / S.a0;
            if (R.drop) {
                // the drop: a storm across every lane, and a fireball
                for (let i = 0; i < 9; i++) meteor(i / 8, 0.9 * c.punch, 0.05 + 0.3 * Math.random(), 0.4 + 0.4 * Math.random(), 0.12, 0.22 + 0.1 * Math.random(), Math.random());
                meteor(0.5, 1.5 * c.punch, 0.02, 1.2, 0.4, 0.35, 0.5);
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), hue = Math.random();
                meteor((S.n++ * 0.618034) % 1, h, 0.1 + 0.2 * Math.random(), 0.3, 0.12, 0.16, hue, (x, y) => {
                    // it bursts: a flash, and sparks thrown out all round
                    dotDye(x, y, c.dye(h * 1.2, 2.2, hue), r * 0.18);
                    for (let i = 0; i < 8; i++) {
                        const th = i * 0.7854 + Math.random() * 0.4, ux = Math.cos(th), uy = Math.sin(th), d = 0.04 + 0.05 * Math.random();
                        dotDye(x + ux * d / c.aspect, y + uy * d, c.dye(h, 2.4, hue + 0.1), r * 0.06);
                        splatPush(x + ux * d / c.aspect, y + uy * d, ux * F * 0.5 * h, uy * F * 0.5 * h, r * 0.25);
                    }
                });
            } else if (R.mid.struck) {
                meteor((S.n++ * 0.618034) % 1, 0.6 * c.hit(R.mid.strength), 0.1 + 0.3 * Math.random(), 0.22, 0.09, 0.15, Math.random());
            }
            if (R.high.struck) meteor(Math.random(), 0.5 * c.hit(R.high.strength), 0.1 + 0.5 * Math.random(), 0.07, 0.06, 0.06, Math.random());
        },
    },

    // ---------------------------------------------------------------- RANDOM, MIX
    // Rigs that play other rigs (see playLayer): each one keeps its own memory and its own
    // colours, its mode's palette; the water is the panel's.
    //
    // RANDOM plays one at a time and moves on to another every two bars — on the eighth kick,
    // so the change lands on the beat — or at once on a drop, or after twelve seconds when
    // there is no beat to count. The new one starts with the kick it lands on.
    RANDOM: {
        plays: true,
        init: () => ({ layer: null, since: 0, kicks: 0, solid: null }),
        frame (c) {
            const { R, S } = c, kick = solidKick(S, R);
            S.since += c.dt;
            if (kick) S.kicks++;
            let fresh = false;
            if (!S.layer || (kick && S.kicks % 8 === 0 && S.since >= 3) || (R.drop && S.since >= 2) || S.since >= 12) {
                S.layer = newLayer(pickOne(SHOW_RIGS, S.layer ? [S.layer.name] : []));
                S.since = 0; S.kicks = 0; fresh = kick;
            }
            rigCurl = playLayer(c, S.layer, fresh);
        },
    },

    // MIX plays two or three at once: at most one of those drawn round the middle, with one or
    // two of those that keep to a place of their own (the floor, the top, the sky, a swarm).
    // Every four bars, or on a drop, the one that has played longest leaves and another of
    // its kind comes in.
    MIX: {
        plays: true,
        init: () => ({ layers: [], since: 0, kicks: 0, solid: null, bound: null }),
        frame (c) {
            // instruments, each with an effect of its own (see mixPlan): a layer per source, kept while
            // its effect stays the same, played with that source's rhythm
            const plan = mixPlan();
            if (plan) {
                const S = c.S, bound = {};
                for (const p of plan) {
                    const L = S.bound && S.bound[p.id];
                    bound[p.id] = L && L.name === p.name ? L : newLayer(p.name);
                }
                S.bound = bound;
                let curl = 0;
                for (const p of plan) curl = Math.max(curl, playLayer(c, bound[p.id], false, 1 / Math.sqrt(plan.length), p.R));
                rigCurl = curl;
                return;
            }
            const { R, S } = c, kick = solidKick(S, R);
            S.since += c.dt;
            if (kick) S.kicks++;
            let fresh = null;
            if (!S.layers.length) {
                const names = Math.random() < 0.7 ? [pickOne(MIX_CENTRE)] : [], n = Math.random() < 0.2 ? 3 : 2;
                while (names.length < n) names.push(pickOne(MIX_AROUND, names));
                S.layers = names.map(newLayer);
            } else if ((kick && S.kicks % 16 === 0 && S.since >= 6) || (R.drop && S.since >= 3) || S.since >= 20) {
                const out = S.layers.shift(), kind = MIX_CENTRE.includes(out.name) ? MIX_CENTRE : MIX_AROUND;
                S.layers.push(fresh = newLayer(pickOne(kind, [out.name, ...S.layers.map(l => l.name)])));
                S.since = 0; S.kicks = 0;
            }
            // they share one picture: each draws a little fainter, so together they are about as bright as one
            let curl = 0;
            for (const layer of S.layers) curl = Math.max(curl, playLayer(c, layer, kick && layer === fresh, 1 / Math.sqrt(S.layers.length)));
            rigCurl = curl;
        },
    },

    // ---------------------------------------------------------------- PULSE
    // A speaker cone seen from the front. The kick pushes it out: a flash at the centre and a
    // thick ring that leaves at speed, followed by a smaller one, so the rings stand out in time
    // with the kicks. A snare is the room answering: a ring that comes in from the edge and
    // closes on the centre. Notes send a thin ring part of the way out, hats a quick ripple.
    // With no beat the centre breathes with the music.
    PULSE: {
        init: () => ({ rings: [], k: 0 }),
        frame (c) {
            const { R, S, F, r } = c, cx = 0.5, cy = 0.5;
            const edge = Math.min(0.5, 0.52 * c.aspect);
            const ring = (amp, base, reach, life, thick, glow, wake, hue, delay = 0) => {
                const p = { x: cx, y: cy, base, amp, reach, life, thick, glow, wake, hue, age: -delay, last: 0, rad: 0 };
                S.rings.push(p);
                if (S.rings.length > 24) S.rings.shift();
                return p;
            };
            // bed: the centre breathes with the music, and is pushed back by every kick
            const L = c.level(Math.max(R.low.level, R.mid.level)) * c.duck;
            if (L > 0.03) dotDye(cx, cy, c.dye(L * 0.8, 0.08 * c.step, 0.5), r * (0.4 + 0.5 * L));
            const low = c.arrive(R.low);
            if (R.low.struck) { const hue = (S.k++ % 2) ? 0.42 : 0.58; S.kick = [ring(0, 0.03, 0.3, 0.8, 0.12, 2.2, 0.12, hue), ring(0, 0.03, 0.3, 0.8, 0.07, 2.2, 0, hue, 0.09)]; }
            if (low > 0 && S.kick) {
                const s = Math.min(1.3, R.low.strength), beat = R.kickJitter < 0.15 ? R.kickEvery : 0.55;
                S.kick.forEach((p, i) => {
                    if (i === 0 || s >= 0.7) p.amp += low * [1, 0.55][i];
                    p.reach = (0.3 + 0.55 * s / 1.3) * edge * 1.6;
                    p.life = Math.min(1.1, Math.max(0.5, 1.3 * beat)) * (0.6 + 0.4 * s);
                });
                dotDye(cx, cy, c.dye(low * 1.4, 1.8, S.kick[0].hue), r * (0.4 + 0.9 * s));
                for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; splatPush(cx + Math.cos(a) * 0.06 / c.aspect, cy + Math.sin(a) * 0.06, Math.cos(a) * F * 0.4 * low / c.aspect, Math.sin(a) * F * 0.4 * low, r * 1.5); }
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare);
                ring(h * 1.1, edge * 0.95, -edge * 0.8, 0.45, 0.06, 2.4, 0.1, 0.62);
                ring(h * 0.5, edge * 0.95, -edge * 0.8, 0.45, 0.045, 2.4, 0, 0.62, 0.06);
            }
            if (R.drop) {
                dotDye(cx, cy, c.dye(1.5 * c.punch, 2.6, 0.5), r * 4);
                for (let i = 0; i < 4; i++) ring(1.5 * c.punch / (1 + 0.4 * i), 0.03, edge * 1.9, 1.3, 0.12 - 0.02 * i, 2.4, i ? 0 : 0.2, 0.5 + 0.04 * i, i * 0.1);
            }
            if (R.mid.struck) S.note = ring(0, 0.03, edge * (0.35 + 0.3 * Math.random()), 0.45, 0.045, 1.6, 0, 0.5 + 0.12 * Math.random());
            const mid = c.arrive(R.mid), high = c.arrive(R.high);
            if (mid > 0 && S.note) S.note.amp += mid * 0.9;
            if (R.high.struck) S.tick = ring(0, 0.02, edge * 0.25, 0.2, 0.035, 1.2, 0, 0.55);
            if (high > 0 && S.tick) S.tick.amp += high * 0.7;
            runRipples(c, S.rings);
        },
    },

    // ---------------------------------------------------------------- BOUNCE
    // Twelve drops leap out of a ring of liquid (see LIQUID), and all keep to the beat, each at a pace of
    // its own: in thirty-two beats the slowest makes sixteen leaps and the quickest twenty-two. So they set
    // out together, fall out of step into waves that run round the ring, and come together again. A kick
    // stamps on the ring: it springs, light runs out over the floor, and the drops fly higher. A snare
    // turns the ring by one drop. A note calls the drop its pitch belongs to, low ones on one side and
    // high ones on the other; without a beat it is the notes alone that make them leap. Hats glint on
    // them. On the drop all start again together. When the music stops they stay in the ring, which lies
    // still and goes out. Behind it hangs a mist: every drop that falls in throws some up in its colour.
    BOUNCE: {
        init: () => ({ liquid: newLiquid(), busy: 0 }),
        frame (c) {
            const { R, S, F } = c, L = S.liquid, look = L.look = liquidLook(c.aspect), dt = c.dt;
            if (!liquids.includes(L)) liquids.push(L);
            L.fed = true;
            L.view = stageView;
            look.pitch += 0.035 * Math.sin(c.t * 0.23);             // the camera breathes
            const single = PALETTE.mode === 'SINGLE';
            L.ink = PALETTE.mode === 'MONO' ? [0, 0, 0] : single ? [PALETTE.singleHue, Math.min(0.98, PALETTE.singleRange), 1] : [0, 1, 1];
            const colour = (v, turn) => rigColor(v, single ? Math.abs((((turn % 1) + 1) % 1) * 2 - 1) : turn);
            L.clock.hear(c.t, dt, R);
            if (config.PAUSED) { for (const d of L.drops) d.moved = true; return; }         // it stands still, and finds its way back into the beat afterwards
            liquidWatch(dt);

            // it comes up with the music and stays a moment after it
            L.silent = c.seen > 0.05 ? 0 : L.silent + dt;
            L.show += L.silent < 1.5 ? Math.min(1 - L.show, dt / 0.5) : -Math.min(L.show, dt / 2);
            // whether there is a beat: a couple of them without a kick, and the drops leave off
            S.busy += ((R.quiet < 2.6 * L.clock.beat ? 1 : 0) - S.busy) * (1 - Math.exp(-dt / 0.35));

            const low = c.arrive(R.low), high = c.arrive(R.high);
            liquidMove(L, dt, {
                rest: 0.75 * c.seen * S.busy, lift: 0.30, notes: 0.30 + 0.55 * (1 - S.busy), busy: S.busy,
                kick: Math.min(1.2, 0.9 * low), stamp: R.low.struck, snare: R.snare, hat: Math.min(1, high), drop: R.drop, tones: R.tones,
            });

            if (liquidPrograms.state === 'failed') for (const d of L.drops) {       // no such shaders on this GPU: the drops are drawn in dye
                const a = (d.i / 12 + L.turn + L.drift) * 6.2832, x = Math.cos(a) + d.hx, z = Math.sin(a) + d.hz;
                for (const [y, size] of [[d.y, 1], [(d.y + d.tail) / 2, 0.5], [d.tail, 0.25]]) {
                    const [px, py, near] = liquidPlace(look, x, Math.max(0, y), z);
                    dotDye(px, py, colour(0.14 * L.show * c.step, d.i / 12), c.r * 0.5 * size * near);
                }
            }
            for (const { x, z, hard, turn } of L.landed) {
                const [px, py, near] = liquidPlace(look, x, 0.04, z), w = hard * L.show;
                dotDye(px, py, colour(softColor(w, c.gain * 1.4, AUDIO.COLOR_KNEE), turn), c.r * 2.2 * near);
                splatPush(px, py, x * F * 0.10 * w, F * 0.35 * w, c.r * 1.6 * near);
            }
            if (low > 0) for (let k = 0; k < 8; k++) {              // and a kick blows it outwards
                const a = (k + 0.5) / 8 * 6.2832, [px, py] = liquidPlace(look, Math.cos(a) * 1.15, 0.02, Math.sin(a) * 1.15);
                splatPush(px, py, Math.cos(a) * F * 0.18 * low, Math.sin(a) * F * -0.06 * low, c.r * 3);
            }
        },
    },
    // ---------------------------------------------------------------- SHANSHUI
    // Mountains in ink on paper (see LANDSCAPE). A kick draws one up out of the near ranges and sends a wave
    // along all of them; a snare puts up a group of steep pillars farther back. The farthest summits are the
    // notes, low ones to the left and high ones to the right, so a melody runs along the skyline. What is
    // sustained lifts the ground: the bass in front, the treble far off. On the drop the highest mountain of
    // all rises in the middle distance, and a red sun behind it. In the valleys lies mist: it gathers where the
    // music is quiet, and every mountain that rises pushes it aside.
    SHANSHUI: {
        init: () => ({ own: 1, n: 0, side: 1, at: 0.5, kick: null, wave: null, notes: [], drop: 0 }),
        frame (c) {
            const { R, S, F, r } = c, L = landscape(), P = L.play, near = [1, 2, 0, 3];
            P.low = Math.max(P.low, c.level(R.low.level)); P.mid = Math.max(P.mid, c.level(R.mid.level)); P.high = Math.max(P.high, c.level(R.high.level));
            P.loud = Math.max(P.loud, c.seen); P.kick = Math.max(P.kick, Math.min(1.2, R.low.env));
            const low = c.arrive(R.low), hat = c.arrive(R.high);
            P.hat = Math.max(P.hat, Math.min(1, hat));
            const foot = i => landFoot(i / (LAND.RANGES - 1)), stir = (i, x, h) => {
                // the mist parts where a mountain rises
                for (const s of [-1, 1]) splatPush(x + s * 0.09, foot(i) + 0.05, s * F * 0.2 * h, F * 0.04 * h, r * 14);
            };

            if (R.low.struck) {
                const i = near[S.n % 4], x = (0.24 + S.n * 0.618034) % 1;
                S.n++;
                S.at = i ? 0.05 + 0.9 * x : x < 0.5 ? 0.5 * x : 1 - 0.5 * (1 - x);          // the nearest keep to the sides, or there would be nothing to see behind them
                S.kick = landRaise(i, S.at, 0.30 + 0.12 * Math.random(), 0);
                S.wave = landWave(i, S.at, 0);
                S.range = i;
            }
            if (low > 0 && S.kick) {
                const h = c.hit(R.low.strength);
                S.kick.high = S.kick.unit * Math.min(1.35, 0.22 + 0.62 * h);
                S.wave.strong = Math.min(1.3, h);
                stir(S.range, S.at, low);
            }
            if (R.snare > 0) {
                const h = c.hit(R.snare), i = 4 + (S.n % 2), x = 0.06 + 0.88 * ((S.at + 0.42 + 0.16 * Math.random()) % 1);
                landRaise(i, x, 0.19 + 0.06 * Math.random(), Math.min(1.3, 0.40 + 0.5 * h), { pillars: true, quick: 2.4, soft: 0.26, stand: 1.3, sink: 0.7 });
                landWave(i, x, 0.5 * Math.min(1.3, h));
                stir(i, x, 0.6 * h);
            }
            if (R.tones) R.tones.forEach((tone, k) => {
                if (!(tone.hit > 0)) return;
                let m = S.notes[k];
                if (!m || !L.ranges.some(g => g.hills.includes(m))) m = S.notes[k] = landRaise(6 + k % 3, 0.07 + 0.86 * k / 11, 0.10 + 0.05 * Math.random(), 0, { quick: 1.3, soft: 0.5, stand: 0.9, sink: 0.9 });
                m.high = Math.max(m.high * 0.7, m.unit * (0.5 + 0.8 * Math.min(1.2, tone.hit)));
                m.stand = m.age + 0.9;
            });
            const own = c.own(2.4);
            if (own > 0) {
                const x = (0.3 + S.n++ * 0.618034) % 1;
                landRaise(near[S.n % 4], 0.05 + 0.9 * x, 0.36, 0.3 + 0.7 * own, { quick: 0.5, soft: 0.9, stand: 3, sink: 2 });
            }
            if (R.drop) {
                const x = S.drop++ % 2 ? 0.63 : 0.37;
                landRaise(3, x, 0.52, 1.45, { quick: 1.1, soft: 0.32, stand: 7, sink: 3 });
                landWave(3, x, 1.3);
                L.sun.x = 1 - x + (x < 0.5 ? 0.08 : -0.08); L.sun.left = 16;
                for (let k = 0; k < 6; k++) stir(1 + k, k % 2 ? 0.25 : 0.75, 0.9 * c.punch);
            }

            // the mist: three banks of it drift in the valleys, thicker where there is less to hear, on a light wind
            const thick = (0.22 + 0.30 * (1 - c.seen) + (gathering ? 0.4 * gathering.depth : 0)) * c.step;
            for (let k = 0; k < 3; k++) {
                const i = [1.6, 3.4, 5.6][k], x = 0.5 + 0.55 * Math.sin(c.t * (0.13 + 0.04 * k) + k * 2.1), v = thick * [0.12, 0.16, 0.12][k];
                dotDye(x, foot(i) + 0.06, { r: v, g: v, b: v }, r * 14);
                splatPush((c.t * 0.07 + k * 0.37) % 1, foot(i) + 0.05, F * 0.018 * c.step, 0, r * 8);
            }
        },
    },
};

// ============================================================
// BAR CLOCK — which beat of the bar it is, for what should fall on its first (see WASH, AUTOPLAY).
//
// A BeatClock, and for each of four beats in a row what speaks for it being the first: a snare falls on the
// second and the fourth, and so does the clap that lies on top of a kick, which leaves those two brighter than their
// neighbours; a kick falls more often on the first than on any other; the chord changes with the bar; and
// after a break the drums come back on the first (Rhythm's drop), which is the surest sign there is. A good
// guess, not more: music in three has no first beat here, and where nothing tells the beats apart it is one
// of them, always the same.
// ============================================================
class BarClock {
    constructor () {
        this.clock = new BeatClock();
        this.signs = new Float32Array(4);       // what speaks for each
        this.one = 0;                           // which of the four it is
        this.beat = 0;                          // the clock's, when it was last heard: at another pace all of this begins again
        this.quiet = 1e9;
        this.kick = -1e9;                       // when the last one fell
        this.last = null;                       // the beat being played
        this.sound = [0, 1, 2].map(() => new Float32Array(72)); this.frames = 0;    // its spectrum so far, and those of the two before it
        this.change = 0.1;                      // how much one usually differs from the one before the last
        this.edge = [0, 0, 0, 0];               // what clap, snare and hats sound like just before this beat and as it falls: how much, in how many frames
        this.bright = 0; this.brights = 0;      // how much brighter it got on the last one, and usually gets
    }

    // Whether there is a beat to go by.
    get steady () { return this.clock.sure >= 4 && this.quiet < 4 * this.clock.beat; }

    // t: seconds. R: the rhythm it follows. bytes, binHz: its spectrum (see Rhythm).
    hear (t, dt, R, bytes, binHz) {
        const C = this.clock, signs = this.signs;
        C.hear(t, dt, R);
        this.quiet = R.quiet;
        if (!this.beat || Math.abs(C.beat / this.beat - 1) > 0.05) { this.beat = C.beat; signs.fill(0); }
        this.beat += (C.beat - this.beat) * Math.min(1, dt / 2);
        const at = C.at + C.owed, n = Math.round(at), place = k => ((k % 4) + 4) % 4, fade = Math.exp(-dt / (48 * C.beat));
        for (let k = 0; k < 4; k++) signs[k] *= fade;

        // the hits that are on a beat
        if (Math.abs(at - n) < 0.17) {
            const kick = Math.pow(Math.min(1.3, R.low.hit), 2), snare = Math.pow(Math.min(1.3, R.snare), 2);
            signs[place(n)] += 0.5 * kick - 0.5 * snare;
            signs[place(n + 2)] -= 0.25 * kick + 0.5 * snare;
            signs[place(n + 1)] += 0.5 * snare - 0.125 * kick; signs[place(n - 1)] += 0.5 * snare - 0.125 * kick;
            if (R.drop && t - this.kick > 2.5 * C.beat) signs[place(n)] += 5;
        }
        if (R.low.hit > 0.3) this.kick = t;
        // the claps
        if (bytes) {
            const near = at - n, E = this.edge, from = Math.round(1200 / binHz), to = Math.round(6000 / binHz);
            if (near > -0.25 && near < 0.2) {
                let sum = 0;
                for (let k = from; k < to; k++) sum += RHYTHM_AMP[bytes[k]];
                E[near < 0 ? 0 : 2] += sum; E[near < 0 ? 1 : 3]++;
            } else if (E[1] && E[3]) {
                const bright = Math.max(0, E[2] / E[3] - E[0] / E[1]), back = Math.min(1.5, Math.max(-1.5, (bright - this.bright) / (this.brights || 1e9)));
                const beat = near >= 0.2 ? n : n - 1;
                signs[place(beat + 1)] += 0.4 * back; signs[place(beat - 1)] += 0.4 * back; signs[place(beat)] -= 0.4 * back; signs[place(beat + 2)] -= 0.4 * back;
                this.brights += (Math.max(bright, this.bright) - this.brights) * (this.brights ? 0.12 : 1);
                this.bright = bright; E.fill(0);
            }
        }
        // The chord: a beat sounds unlike the last but one (which had the same drums) where a bar has begun between them, so on its first and its second.
        const beat = Math.floor(at);
        if (beat !== this.last) {
            if (this.frames > 3 && beat === this.last + 1 && this.quiet < 8 * C.beat) {
                const [now, , before] = this.sound, mean = v => v.reduce((a, b) => a + b, 0) / v.length, a = mean(now), b = mean(before);
                let ab = 0, aa = 0, bb = 0;
                for (let k = 0; k < now.length; k++) { ab += (now[k] - a) * (before[k] - b); aa += (now[k] - a) ** 2; bb += (before[k] - b) ** 2; }
                if (aa > 0 && bb > 0) {
                    const differs = 1 - ab / Math.sqrt(aa * bb), much = Math.min(2.5, differs / this.change), ended = this.last;
                    this.change += (Math.max(0.01, differs) - this.change) * 0.12;
                    signs[place(ended)] += 0.6 * much; signs[place(ended - 1)] += 0.6 * much; signs[place(ended - 2)] -= 0.6 * much; signs[place(ended - 3)] -= 0.6 * much;
                }
            }
            this.last = beat; this.frames = 0;
            this.sound.unshift(this.sound.pop().fill(0));
        }
        if (bytes && at - beat > 0.12) {
            const from = Math.round(80 / binHz), now = this.sound[0];
            for (let k = 0; k < now.length; k++) now[k] += bytes[from + k];
            this.frames++;
        }

        let best = this.one;
        for (let k = 0; k < 4; k++) if (signs[k] > signs[best] + (best === this.one ? 4 : 0)) best = k;
        this.one = best;
    }

    // Seconds until the next beat that is at least `least` seconds away; every: 4 for a first one of a bar, 2 for a first or a third, 1 for any.
    until (least, every = 1) {
        const C = this.clock, at = C.at + C.owed, first = this.one % every;
        return (first + every * Math.ceil((at + least / C.beat - first) / every) - at) * C.beat;
    }
}

// ============================================================
// BUILD-UP — before a chorus or a drop the music gathers itself, and the picture does so with it: it is drawn
// in towards the middle and the dark closes round it; and with the first kick everything flies apart again.
//
// What is heard as gathering (BuildUp): the kick has stopped, and since then something grows that is not just
// another chord: rolls come faster than the drums usually do, the drums or the noise get louder, or the sound
// climbs, as it does with a riser or an opening filter. A break in which nothing grows is only a break. It is over
// when a kick as big as the others falls on the first beat of a bar, or after a silence, or when the kicks are
// back to their usual pace: a roll on the toms falls on every beat, and is none of these.
// ============================================================
class BuildUp {
    constructor () {
        this.tension = 0;                   // how far it has built up, 0..1
        this.freed = 0;                     // on the frame the drums come back: how far it had
        this.beats = 0;                     // for how many beats it has been building
        this.kick = null; this.snare = null;    // how loud those usually get, dB
        this.known = 0;                     // how many kicks it has heard, up to ten: what has not been there cannot be missed
        this.last = -1e9;                   // when the last of them fell, s
        this.gaps = [];                     // the time between them, lately
        this.struck = -1e9; this.judged = true; this.after = 0; this.hushed = false;    // the low hit being looked at: when, how long after the last one, and whether nothing at all was played before it
        this.called = -1e9;                 // when Rhythm last called a drop
        this.loud = true;                   // whether the lows are anywhere near as loud as a kick
        this.any = -1e9; this.lowest = -1e9;    // the last hit of any kind, and the last low one of some size
        this.hits = []; this.lows = [];     // when drums (not hats) were struck in the last beats, and which of that was low
        this.pace = null;                   // how many of them there usually are in a beat
        this.waiting = 0;                   // since when a kick is back that may be part of a roll
        this.cell = new Float32Array(5); this.frames = 0;   // what was heard in this tenth of a second: low, body, air (power), and how high it lies
        this.usual = null;                  // the same as it usually is
        this.past = [];                     // the tenths since the last kick
        this.grown = 0;                     // what has grown since, 0 to 1 and more
    }

    // R: the rhythm it follows. bars: a BarClock that has heard this frame. bytes, binHz: its spectrum.
    hear (t, dt, R, bars, bytes, binHz) {
        const { low, mid, high } = R, C = bars.clock, sure = C.sure >= 4, beat = sure ? C.beat : 0.5;
        // how loud each range is: low, mid, high, bass
        const amp = RHYTHM_RANGES.map(r => {
            const from = Math.max(1, Math.round(r.lo / binHz)), to = Math.min(bytes.length - 1, Math.round(r.hi / binHz));
            let sum = 0;
            for (let k = from; k <= to; k++) sum += RHYTHM_AMP[bytes[k]];
            return sum / (to - from + 1);
        });
        const dB = a => 20 * Math.log10(Math.max(a, 1e-7)), lows = dB(amp[0]), mids = dB(amp[1]);
        const lately = (list, long) => { while (list.length && t - list[0] > long) list.shift(); return list.length; };
        const top = (was, now) => was === null ? now : now > was ? was + (now - was) * (1 - Math.exp(-dt / 0.05)) : was - 0.25 * dt;
        this.kick = top(this.kick, lows); this.snare = top(this.snare, mids);
        this.freed = 0;

        // what is struck
        const big = low.struck && lows > this.kick - 20, quiet = t - this.any > 0.8 * beat;
        if ((big || (mid.struck && mids > this.snare - 18)) && t - (this.hits[this.hits.length - 1] || 0) > 0.05) this.hits.push(t);
        if (big) this.lows.push(t);
        if (big || mid.struck || high.struck) this.any = t;
        const pace = lately(this.hits, 1.5 * beat) / 1.5, toms = stepUp(0.8, 1.8, lately(this.lows, 1.5 * beat) / 1.5);
        if (R.drop) this.called = t;
        this.loud = lows > this.kick - 12;
        if (low.struck) {
            this.struck = t; this.judged = false; this.after = t - this.lowest; this.hushed = quiet;
            if (big) this.lowest = t;
        }

        // Is that a kick, one as big as the others? (Smaller will do where the kicks had gone missing.)
        if (!this.judged && t - this.struck > 0.1) this.judged = true;
        if (!this.judged && lows > this.kick - (t - this.called < 0.07 ? 12 : 7)) {
            this.judged = true; this.lowest = this.struck;
            const at = C.at + C.owed - bars.one, phase = at - 4 * Math.floor(at / 4);
            let back = true;
            if (this.tension > 0.12 && (this.missing > 0.3 || this.waiting)) {
                back = !sure || phase < 0.25 || phase > 3.86 || this.hushed || (this.waiting && this.after > 0.85 * beat);
                if (back) { this.freed = this.tension; this.tension = 0; } else if (!this.waiting) this.waiting = t;
            } else this.waiting = 0;
            if (back) this.start(t);
        }
        if (this.waiting && t - this.waiting > 4.2 * beat) this.start(t);

        // how long it has been missing, next to the longest it usually pauses
        const every = Math.min(4 * beat, this.gaps.length >= 3 ? Math.max(...this.gaps) : 2 * beat);
        this.missing = this.known >= 6 ? stepUp(1.12, 1.55, (t - this.last) / every) : 0;

        this.listen(amp, bytes, binHz, beat, t - this.last > 0.6 * beat, toms);
        if (this.pace === null && this.known > 5) this.pace = pace;
        if (this.missing < 0.02) this.pace += (pace - this.pace) * (1 - Math.exp(-dt / 6));
        const to = this.missing * Math.min(1, this.grown + (this.pace === null ? 0 : 0.65 * stepUp(0.8, 2.2, pace - this.pace)));
        // it lets go slowly where nothing more grows, more slowly yet in the silence before the drums come, and soon where they never stopped
        const slow = to > this.tension ? 0.3 : this.missing < 0.5 && !this.waiting ? 0.6 : t - this.any > 0.5 * beat ? 6 : 2.5;
        this.tension += (to - this.tension) * (1 - Math.exp(-dt / slow));
        this.beats = this.tension > 0.12 ? this.beats + dt / beat : 0;
    }

    // A kick: the next passage without one begins here.
    start (t) {
        if (t - this.last < 4) this.gaps.push(t - this.last);
        if (this.gaps.length > 8) this.gaps.shift();
        this.known = Math.min(10, this.known + 1);
        this.last = t; this.waiting = 0; this.past.length = 0; this.grown = 0;
    }

    // What has grown since the last kick: how loud the last beat is, and how high it lies, next to the quietest bar of the
    // break, a bar being as loud as its loudest beat: chords that come and go do not grow. And only as far as it is the
    // most there has been, which a voice is not that has only paused. Air there may be more of from the beginning: a roll
    // of a beat or two has no quiet bar before it, so that is compared with what is usual as well.
    listen (amp, bytes, binHz, beat, missed, toms) {
        const cell = this.cell, from = Math.round(250 / binHz), to = Math.min(bytes.length, Math.round(14000 / binHz));
        cell[0] += amp[0] ** 2; cell[1] += (6 * amp[3]) ** 2 + (105 * amp[1]) ** 2; cell[2] += amp[2] ** 2;
        for (let k = from; k < to; k++) { const a = RHYTHM_AMP[bytes[k]] / k; cell[3] += a; cell[4] += a * Math.log2(k / from); }
        if (++this.frames < 6) return;
        const dB = p => 10 * Math.log10(p + 1e-14), read = (c, n) => [dB(c[0] / n), dB(c[1] / n), dB(c[2] / n), c[4] / (c[3] || 1)];
        const heard = Float32Array.from(cell, v => v / this.frames);
        cell.fill(0); this.frames = 0;
        if (!this.usual) this.usual = heard.slice();
        else if (this.missing < 0.02) heard.forEach((v, k) => { this.usual[k] += (v - this.usual[k]) * 0.025; });
        if (!missed) return;
        const past = this.past, n = Math.max(2, Math.round(beat * 10));
        past.push(heard);
        if (past.length > 80 + n) past.shift();
        if (past.length <= n) return;
        // the sound of every beat's length of it, one beginning at each tenth of a second
        const beats = [];
        for (let i = 0; i + n <= past.length; i++) {
            const sum = new Float32Array(5);
            for (let j = i; j < i + n; j++) for (let k = 0; k < 5; k++) sum[k] += past[j][k];
            beats.push(read(sum, n));
        }
        const N = beats.length, now = beats[N - 1], usual = read(this.usual, 1), floor = [this.kick - 22, usual[1] - 12, usual[2] - 10, 0];
        const skip = Math.min(2 * n, N >> 2), bar = Math.max(1, Math.min(4 * n, (N - skip) >> 1));       // (what rings on from before the break is not its beginning)
        const more = (k, was = 1e9) => {
            const at = i => Math.max(floor[k], beats[i][k]), top = (i, m) => { let most = at(i); for (let j = 1; j < m; j++) most = Math.max(most, at(i + j)); return most; };
            for (let i = skip; i + bar < N || i === skip; i++) was = Math.min(was, top(i, bar));
            return Math.max(0, at(N - 1) - was - 2 * (top(skip, N - skip) - at(N - 1)));
        };
        const louder = Math.max(0.8 * toms * more(0), more(1), more(2, Math.max(usual[2], now[2] - 9)));
        const higher = Math.max(now[1], now[2] + 10) < usual[1] - 22 ? 0 : more(3);         // (what is left of a sound as it dies away does not count)
        this.grown = stepUp(2, 8.5, louder) + 0.8 * stepUp(0.1, 0.6, higher);
    }
}

const BUILD = {
    DARK: 0.96, DUSK: [0.62, 0.68, 0.66],   // how much of the light the edges lose at most; and how much of each colour, on paper
    PULL: 0.85, WIND: 0.30,                 // how fast the picture is drawn in, e-folds a second, and wound up, radians a second
    FLING: 2.7, SPIN: 1.2, OUT: 0.17,       // how fast it flies apart and unwinds, and in how long that has died to a third, s
    LIGHT: 0.8, GLEAM: 0.1,                 // how much brighter it is where the light runs out over it; and on paper, which is white already
};
// (What is on, or left of it: `gathering`, further up.)
const build = { ear: new BuildUp(), at: 0, side: 1 };

const buildPrograms = { state: 'none' };
// What is on the screen times the light that is left there: that is in rgb, plus a where it is more than there was.
const buildSource = `
    precision highp float;
    varying vec2 vUv;
    uniform vec4 gather;        // how far it has been drawn together; how far out the light has run, and how strong it is
    uniform vec3 lost;          // how much of each colour goes at the edge
    uniform vec2 shape;         // the screen, a little rounder than it is

    void main () {
        float r = length((2.0 * vUv - 1.0) * shape), far = (r - gather.y) / 0.32;
        float shade = gather.x * (0.20 + 0.80 * smoothstep(mix(1.0, 0.10, gather.x), mix(2.0, 1.30, gather.x), r));
        vec3 light = (1.0 - shade * lost) * (1.0 + gather.z * exp(-far * far));
        light += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 160.0;     // (or the shade would show its steps)
        float more = step(1.004, max(light.r, max(light.g, light.b)));
        gl_FragColor = vec4(light - more, more);
    }
`;

// Once a frame, before anything asks what the rhythm is.
function buildTend () {
    const audio = window.__audio, R = audio && audio.ready && audio.mainRhythm, now = performance.now(), dt = Math.min(0.1, (now - build.at) / 1000), E = build.ear, much = config.BUILD_UP;
    build.at = now;
    if (!R) E.tension = E.freed = 0;
    else {
        wash.bars.hear(now / 1000, R.dt, R, audio.beatData, audio.binToHz);
        E.hear(now / 1000, R.dt, R, wash.bars, audio.beatData, audio.binToHz);
        // it knows better than the rhythm what the drop is: after a passage it has followed, and not where the lows only seem loud because all is quiet
        if (much > 0 && E.known >= 6) R.drop = E.freed > 0.12 || (R.drop && E.loud);
    }
    // the longer it goes on the closer it gets: a fill of a bar draws it together little more than half as far as a build-up of four
    const to = much * E.tension * (0.6 + 0.4 * stepUp(2, 10, E.beats));
    let G = gathering;
    if (!G) {
        if (to < 0.02) return;
        G = gathering = { depth: 0, hold: 0, holdV: 0, pace: 0, turn: 0, fling: 0, out: 9, side: build.side = -build.side };
    }
    if (E.freed && much > 0) { G.fling = G.depth; G.out = 0; } else G.out += dt;
    G.depth += (to - G.depth) * (1 - Math.exp(-dt / (to > G.depth ? 0.25 : G.out < 1 ? 0.06 : 0.35)));
    const left = G.fling * Math.exp(-G.out / BUILD.OUT);
    // the mist in the mountains is no picture that could be drawn together: there it is the mountains that crouch
    const flat = landShows() ? 0 : 1;
    G.pace = flat * (BUILD.FLING * left - BUILD.PULL * G.depth);
    G.turn = flat * G.side * (BUILD.SPIN * left - BUILD.WIND * G.depth);
    // what a mode draws in shapes of its own holds back like a spring, and shoots past where it was as it is let go
    const steps = Math.ceil(dt / 0.01), h = dt / steps;
    for (let i = 0; i < steps; i++) { G.holdV += (190 * (G.depth - G.hold) - 11 * G.holdV) * h; G.hold += G.holdV * h; }
    if (to === 0 && G.depth < 0.004 && G.out > 1.5 && Math.abs(G.hold) < 0.004) gathering = null;
}

// Over the finished picture: the dark that has closed round it, and the light that runs out over it when it is let go.
function drawBuild () {
    const G = gathering, paper = lightShows(), light = G.out < 1 ? (paper ? BUILD.GLEAM : BUILD.LIGHT) * G.fling * Math.exp(-G.out / 0.16) : 0;
    if ((G.depth < 0.004 && light < 0.01) || !programsReady(buildPrograms, screenVertexSource, { build: buildSource })) return;
    const { program, uniforms } = buildPrograms.build, wide = gl.drawingBufferWidth / gl.drawingBufferHeight, D = BUILD.DARK;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.useProgram(program);
    gl.uniform4f(uniforms.gather, G.depth, 2.4 * (1 - Math.exp(-G.out / 0.16)), light, 0);
    gl.uniform3f(uniforms.lost, ...(paper ? BUILD.DUSK : [D, D, D]));
    gl.uniform2f(uniforms.shape, 1 + 0.4 * Math.max(0, wide - 1), 1 + 0.4 * Math.max(0, 1 / wide - 1));
    blit(null);
    gl.disable(gl.BLEND);
}

// ============================================================
// WASH — how one scene gives way to the next.
//
// Whoever changes the mode, the filter, the material or the composition says so through changeScene(). The
// picture is kept as it is at that moment, the change is made behind it, and then the new picture washes the
// old one off: it comes from the button that was pressed, or in from an edge, or, when the drums come back,
// out of the middle. Its front runs ahead in tongues, pushes the old picture before it, and drags out in
// streaks what it has run over; and the new mode's colours come in with it.
//
// It sets out at once, however far away the beat is, and arrives with it: slowly at first, and the last of the old picture is gone
// as the beat falls. That is the first beat of a bar if there is one near enough (see BarClock).
//
// Lengths are in heights of the picture, from its lower left corner.
// ============================================================
const WASH = {
    LEAST: 0.45, MOST: 1.4,     // seconds it may take, for a hand that waits
    FREE: 0.8,                  // and what it takes without a beat
    BEATS: 2,                   // how many beats before it lands autoplay lets one go
    BURST: 0.42,                // seconds, out of the middle
    TRAIL: 0.62,                // how far behind its front it drags what it has run over
    TONGUES: 0.40,              // how far ahead of the rest of it the front runs, at most
    PATIENCE: 4,                // seconds a scene has to get its shaders ready
};
const washSource = `
    precision highp float;
    precision highp sampler2D;

    varying vec2 vUv;
    uniform sampler2D uPicture;     // the old one
    uniform float aspectRatio;
    uniform vec4 front;             // where it comes from; how far it has got from there; and where it was when it began
    uniform vec4 water;             // which wash this is (any number); the length its lanes are counted on; how much is left of what it drags; 1: the old picture is on paper

    float chance (vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    float noise (vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + 1.0), f.x), f.y);
    }

    void main () {
        vec2 here = vec2(vUv.x * aspectRatio, vUv.y);
        // it never runs quite straight, and winds as it goes
        vec2 away = here + 0.045 * vec2(sin(here.y * 5.3 + water.x), cos(here.x * 4.7 + water.x)) - front.xy;
        float r = length(away), come = front.z - front.w, wind = 0.30 * sin(2.3 * r + water.x) + 0.14 * sin(5.9 * r - 1.7 * water.x);
        vec2 along = away / max(r, 0.0001), across = vec2(-along.y, along.x), lane = (along * cos(wind) + across * sin(wind)) * water.y + water.x;
        // it runs in tongues, round at the tip, some a good way ahead of the others
        float broad = abs(2.0 * noise(lane * 1.3 + 0.25 * come) - 1.0), narrow = abs(2.0 * noise(lane * 4.1 + 7.0 - 0.6 * come) - 1.0);
        float hair = mix(0.5, noise(lane * 40.0 + 3.0), smoothstep(0.15, 0.9, r));
        float x = r - front.z - ${WASH.TONGUES.toFixed(3)} * smoothstep(0.0, 1.0, come) * (1.0 * (broad - 0.4) + 0.3 * (narrow - 0.4));

        // ahead of it the old picture is pushed along and swirls a little; behind, it is drawn out
        float push = 0.30 * (0.5 + 1.0 * narrow) * smoothstep(0.0, 0.35, come) * exp(-max(x, 0.0) / 0.22), behind = max(-x, 0.0);
        vec2 from = here - along * (push - 0.86 * behind) + across * 0.05 * (noise(here * 5.0 + water.x) - 0.5) * exp(-abs(x) / 0.16);
        vec3 old = texture2D(uPicture, vec2(from.x / aspectRatio, from.y)).rgb;

        // the colour gathers along the edge of the water
        float rim = exp(-pow((x - 0.006) / 0.010, 2.0)) + 0.35 * exp(-pow((x - 0.05) / 0.04, 2.0));
        old *= mix(1.0 + 0.9 * rim, 1.0 - 0.42 * rim, water.w);

        float trail = min(${WASH.TRAIL.toFixed(3)}, 0.7 * come) * (0.10 + 1.5 * (1.0 - narrow) * hair), left = 1.0 - smoothstep(0.0, trail, behind);
        float there = x > 0.0 ? 1.0 : water.z * left * left * (0.35 + 0.65 * smoothstep(0.25, 0.75, hair));
        gl_FragColor = vec4(old * there, there);
    }
`;

const washPrograms = { state: 'none' };
function washReady () { return programsReady(washPrograms, screenVertexSource, { wash: washSource }); }
// next: what is to be changed (see changeScene). bars: where the beats are. (The wash that is on: `washing`, further up.)
const wash = { next: null, bars: new BarClock(), born: performance.now() };

// Changes the scene: `change` does it, before the next frame is drawn. from: the button that was pressed, or 'MIDDLE', 'LEFT',
// 'RIGHT', 'TOP' or 'BOTTOM', or nothing: then one of the edges. seconds: how long it is to take, if that is known.
function changeScene (change, from = null, seconds = 0) {
    wash.next = { changes: [...(wash.next ? wash.next.changes : []), change], from, seconds };
}

// How long it takes if someone is waiting for it: to the first beat of a bar if that is near enough, or else to the third, or to any.
function washLanding () {
    if (wash.bars.steady) for (const every of [4, 2, 1]) { const left = wash.bars.until(WASH.LEAST, every); if (left <= WASH.MOST) return left; }
    return WASH.FREE;
}
// Whether what is on now has the shaders it needs.
function sceneReady () { return currentTrajectory !== 'SHANSHUI' || landReady() || landPrograms.state === 'failed'; }

function washBegin ({ changes, from, seconds }) {
    const look = () => [currentTrajectory, currentPresetName, config.MATERIAL, config.COMPOSITION, filterState.name].join();
    const before = look(), mode = currentTrajectory, light = pageLight, glass = { ...filterState };
    let picture = null;
    if (config.WASH && washReady()) {
        // what is on the screen, with an earlier wash if one is still on
        render(null);
        if (washing) drawWash();
        picture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, picture);
        for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, 0);
    }
    for (const change of changes) change();
    if (!picture) return;
    if (look() === before) { gl.deleteTexture(picture); return; }        // (it was on already)
    if (washing) gl.deleteTexture(washing.picture);

    // where it comes from: a point, and how far from that it begins
    const wide = canvas.width / canvas.height, edges = { LEFT: [-1.1, 0.5], RIGHT: [wide + 1.1, 0.5], TOP: [wide / 2, 2.1], BOTTOM: [wide / 2, -1.1], MIDDLE: [wide / 2, 0.5] };
    let [x, y] = edges[from] || edges[pickOne(wide > 1 ? ['LEFT', 'RIGHT', 'LEFT', 'RIGHT', 'TOP', 'BOTTOM'] : ['TOP', 'BOTTOM', 'TOP', 'BOTTOM', 'LEFT', 'RIGHT'])], start = from === 'MIDDLE' ? 0 : 1.1;
    const b = from && from.getBoundingClientRect && from.getBoundingClientRect();
    if (b && b.width) {             // (or it is a button that is hidden)
        const c = canvas.getBoundingClientRect();
        x = Math.min(wide, Math.max(0, (b.left + b.width / 2 - c.left) / c.height)); y = Math.min(1, Math.max(0, 1 - (b.top + b.height / 2 - c.top) / c.height)); start = 0;
    }
    const corners = [[0, 0], [wide, 0], [0, 1], [wide, 1]], far = (px, py) => Math.hypot(px - x, py - y), middle = Math.atan2(0.5 - y, wide / 2 - x);
    const turns = corners.map(([px, py]) => { const d = Math.atan2(py - y, px - x) - middle; return Math.atan2(Math.sin(d), Math.cos(d)); });
    washing = {
        picture, light, glass, x, y, start, front: start, come: 0, left: 1, seed: 1 + 60 * Math.random(),
        reach: Math.max(...corners.map(([px, py]) => far(px, py))) - start + 0.55 * WASH.TONGUES,
        tabs: far(0.76 * wide, 0.92),       // (their middle: what is written there has to be dark on a light picture)
        span: from === 'MIDDLE' ? [-Math.PI, Math.PI] : [middle + Math.min(...turns), middle + Math.max(...turns)],
        streams: Array.from({ length: 11 }, () => ({ much: Math.pow(Math.random(), 1.5), at: 0.8 * (Math.random() - 0.5), bend: 6.28 * Math.random() })), burst: from === 'MIDDLE', seconds, long: 0, age: 0, last: performance.now(), waits: performance.now(),
    };
    // nothing of the old mode's dye under the new picture
    if (currentTrajectory !== mode) for (const { fbo } of [dye.read, dye.write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }
}

// Once a frame, before the music draws.
function washTend () {
    const audio = window.__audio, R = audio && audio.ready && audio.mainRhythm, now = performance.now();
    // the shaders it needs, early; and in a while those of the landscape, where that costs no frame (see programsReady), and its
    // low ground
    washReady();
    if (now - wash.born > 6000 && gl.getExtension('KHR_parallel_shader_compile')) landReady();
    if (wash.next) { const next = wash.next; wash.next = null; washBegin(next); }

    const W = washing;
    if (!W) return;
    const dt = (now - W.last) / 1000;
    W.last = now;
    if (W.waits) {
        if (!sceneReady() && now - W.waits < 1000 * WASH.PATIENCE) return;
        W.waits = 0; W.long = W.seconds || (W.burst ? WASH.BURST : washLanding());
    } else W.age += dt;
    if (R && R.drop && !W.burst) W.long = Math.min(W.long, W.age + 0.08);       // the drums are back: here already
    const u = W.come = Math.min(1, W.age / W.long), was = W.front;
    W.front = W.start + W.reach * (W.burst ? 1 - Math.pow(1 - u, 1.7) : 0.52 * u + 0.48 * Math.pow(u, 2.2));
    W.left = 1 - stepUp(0.72, 1, u);
    if (u < 1) washPaint(W, was, Math.min(0.05, dt));
    // the filters the browser puts over the whole canvas: the old one goes, and then the new one comes
    if (W.glass.name !== filterState.name) {
        const lies = F => F.name !== 'NONE' && !SHADER_FILTERS[F.name], turn = !lies(filterState) ? 1 : lies(W.glass) ? 0.5 : 0;
        if (u < turn) showGlass(W.glass, 1 - u / turn); else showGlass(filterState, turn < 1 ? (u - turn) / (1 - turn) : 1);
    }
    if (u < 1) return;
    gl.deleteTexture(W.picture);
    washing = null;
}

// The new mode's colours come in with it: streams of dye close behind its front, some stronger than others, and a push the way it
// runs. was: where the front was a frame ago.
function washPaint (W, was, dt) {
    const wide = canvas.width / canvas.height, n = W.streams.length, step = dt * 60, push = 0.05 * AUDIO.SPLAT_FORCE * step * (1 - W.come);
    // (what fades slowly has to come in thinner)
    const much = 0.5 * Math.min(1, config.DENSITY_DISSIPATION / 3), size = 0.10, apart = (W.span[1] - W.span[0]) / n;
    W.streams.forEach((stream, k) => {
        const at = (k + 0.5 + stream.at) / n, runs = Math.max(1, Math.ceil((W.front - was) / 0.03));
        for (let i = 0; i < runs; i++) {
            const r = was + (W.front - was) * (i + 1) / runs - 0.07, angle = W.span[0] + (W.span[1] - W.span[0]) * at + 0.10 * Math.sin(5 * r + stream.bend) + 0.05 * Math.sin(13 * r + 2 * stream.bend);
            const dx = Math.cos(angle), dy = Math.sin(angle), x = (W.x + dx * r) / wide, y = W.y + dy * r;
            if (r < 0.01 || x < -0.03 || x > 1.03 || y < -0.03 || y > 1.03) continue;
            // (where they are close together, near where they come from, there is less in each)
            dotDye(x, y, rigColor(much * stream.much * Math.pow(Math.min(1, r * apart / 0.10), 1.5) * (W.front - was) / runs / 0.05, at), size * (0.4 + 1.3 * stream.much));
            if (i === 0 && k % 2) splatPush(x, y, dx * push, dy * push, 1);
        }
    });
    flushStamps();
}

// Over the new picture: what is still there of the old one.
function drawWash () {
    const W = washing, { program, uniforms } = washPrograms.wash;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, W.picture);
    gl.uniform1i(uniforms.uPicture, 0);
    gl.uniform1f(uniforms.aspectRatio, gl.drawingBufferWidth / gl.drawingBufferHeight);
    gl.uniform4f(uniforms.front, W.x, W.y, W.front, W.start);
    gl.uniform4f(uniforms.water, W.seed, W.start + 0.6 * W.reach, W.left, W.light ? 1 : 0);
    blit(null);
    gl.disable(gl.BLEND);
}

// ============================================================
// AUTOPLAY — a VJ that never tires. It changes the whole scene — mode,
// filter, material, composition — every four bars, so that the new one has come in
// as the first beat of a bar falls (see WASH; without that, on the sixteenth kick), at
// once on a drop, and on a timer when there is no beat to follow. Picking
// any of them by hand takes the controls back. It leaves the paper alone, and shows the
// mountains only by night: a sheet lighting up in a dark room is something to choose, not
// to be surprised by.
// ============================================================
const AUTOPLAY = { on: false, since: 0, kicks: 0, last: 0, solid: null };
// the filters it uses, and the intensity and scale each looks best at
const AUTOPLAY_FILTERS = {
    FROST: [50, 50], DREAM: [50, 50], GRAIN: [100, 50], VIGNETTE: [100, 50],
    HALFTONE: [50, 70], ASCII: [60, 90], DITHER: [100, 70], REEDED: [50, 60],
    RIPPLE: [85, 50], PEBBLED: [85, 50], DIAMOND: [85, 50], MOLTEN: [80, 50],
};

function autoplayScene () {
    const m = Math.random();
    config.MATERIAL = m < 0.6 ? 'DEFAULT' : m < 0.8 ? 'CHROME' : 'OIL';
    applyMaterial();
    applyPreset(pickOne(Object.keys(PRESETS), [currentPresetName, config.MATERIAL === 'DEFAULT' ? 'SHANSHUI' : null]));
    if (Math.random() < 0.5) filterState.name = 'NONE';         // half the time, the picture as it is
    else {
        const name = pickOne(Object.keys(AUTOPLAY_FILTERS), [filterState.name]);
        filterState.name = name;
        [filterState.intensity, filterState.scale] = AUTOPLAY_FILTERS[name];
        if (isGlassFilter(name)) loadGlassPreset(name);
    }
    applyFilter();
    const k = Math.random();
    config.COMPOSITION = k < 0.6 ? 'PLAIN' : k < 0.8 ? 'MIRROR' : 'PUSH';
    applyComposition();
    refreshPanel();
}

// once a frame, after the audio has been analysed
function autoplayTick () {
    if (!AUTOPLAY.on) return;
    const now = performance.now();
    AUTOPLAY.since += Math.min(0.1, (now - AUTOPLAY.last) / 1000);
    AUTOPLAY.last = now;
    const a = window.__audio, R = a && a.ready && a.mainRhythm, kick = !!R && solidKick(AUTOPLAY, R);
    if (kick) AUTOPLAY.kicks++;
    const { bars } = wash, beat = bars.clock.beat, drop = R && R.drop && AUTOPLAY.since >= 3;
    let due = (kick && AUTOPLAY.kicks % 16 === 0 && AUTOPLAY.since >= 6) || AUTOPLAY.since >= 16, left = 0;
    if (config.WASH && bars.steady) {
        // it sets out a little before the first beat of a bar, the fourth since the last one landed
        left = bars.until(0.6 * WASH.BEATS * beat, 4);
        due = left <= WASH.BEATS * beat && AUTOPLAY.since + left > Math.max(6, 15.5 * beat);
    }
    if (!due && !drop) return;
    changeScene(() => { autoplayScene(); rigRetrigger = kick; }, drop ? 'MIDDLE' : null, drop ? 0 : left);
    AUTOPLAY.since = 0; AUTOPLAY.kicks = 0;
}

// Surround on or off (see SURROUND): the switch beside autoplay, the panel's toggle, and the Sources
// rows, which show a pan only while it is on.
function setSurround (on) {
    AUDIO.SURROUND = !!on;
    const b = document.getElementById('surround-toggle');
    if (b) b.classList.toggle('active', AUDIO.SURROUND);
    if (window.__renderMixer) window.__renderMixer();
}

function setAutoplay (on) {
    const was = AUTOPLAY.on;
    AUTOPLAY.on = on; AUTOPLAY.since = 0; AUTOPLAY.kicks = 0; AUTOPLAY.last = performance.now();
    const b = document.getElementById('autoplay-toggle');
    if (b) b.classList.toggle('active', on);
    if (on && !was) changeScene(() => autoplayScene(), b);            // a new scene straight away, so the switch shows
}

// ============================================================
// PRESETS — each mode is a complete "scene": physics + trajectory +
// palette together. Earlier versions only changed physics knobs while
// every mode shared the same random trajectory and full-rainbow palette,
// which is why they all looked alike. (The old DEFAULT was merged into
// RAINBOW — it was the same scene with milder bloom.)
// Each preset patches `config` then forces shader keyword rebuild.
// BRIGHTNESS makes them about equally bright on the screen, whatever each
// one's way of drawing leaves in the dye (see modeGain).
// ============================================================

const PRESETS = {
    FLOW: {                            // what the page opens with: the same values as `config` and PALETTE start with
        _trajectory: 'ANCHORS',        // each band of the sound stirs in its own colour at its own place
        _palette: { mode: 'FULL' },
        DENSITY_DISSIPATION: 3.4,
        VELOCITY_DISSIPATION: 1.16,
        PRESSURE: 0.31,
        CURL: 26,
        SPLAT_RADIUS: 0.32,
        BLOOM: false,
        BLOOM_INTENSITY: 0.31,
        BLOOM_THRESHOLD: 0.38,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.4,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
    SMOKE: {
        _trajectory: 'SMOKE',          // fog cannons fired by the drums
        _palette: { mode: 'MONO' },    // monochrome plumes — actual smoke
        _look: [0.35, -0.3],           // where the mirrors look, from the middle of the screen (see drawFinish)
        DENSITY_DISSIPATION: 2.4,      // a column thins out over a beat or two
        VELOCITY_DISSIPATION: 2.0,     // the room settles between shots
        PRESSURE: 0.6,
        CURL: 3,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.5,
        BLOOM_THRESHOLD: 0.7,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.4,
        SHADING: true,
        BRIGHTNESS: 1.5,
        HIGHLIGHTS: 0.6,
    },
    INK: {
        _trajectory: 'INK',            // brush strokes written on the beat
        _palette: { mode: 'SINGLE', singleHue: 0.60, singleRange: 0.06 }, // deep indigo ink-in-water
        _look: [0.2, -0.35],
        DENSITY_DISSIPATION: 1.5,      // a stroke stays on the page for three or four beats
        VELOCITY_DISSIPATION: 2.0,     // wet paper: a stroke bleeds and curls where it was made, it does not wander
        PRESSURE: 0.9,
        CURL: 2,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.4,
        BLOOM_THRESHOLD: 0.6,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.6,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
    RAINBOW: {
        _trajectory: 'RAINBOW',        // a rainbow raised by every kick, a prism lit by the snare
        _palette: { mode: 'FULL' },    // the full-spectrum showcase
        DENSITY_DISSIPATION: 2.8,      // the colour a bow leaves hangs in the air for a beat
        VELOCITY_DISSIPATION: 0.8,
        PRESSURE: 0.8,
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 1.4,
        BLOOM_THRESHOLD: 0.45,
        SUNRAYS: true,
        SUNRAYS_WEIGHT: 1.0,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.4,
    },
    AQUA: {
        _trajectory: 'AQUA',           // jellyfish that swim on the kick
        _palette: { mode: 'SINGLE', singleHue: 0.5, singleRange: 0.30 },  // default aqua palette
        DENSITY_DISSIPATION: 4.0,      // values set by hand in the panel (2026-11-28)
        VELOCITY_DISSIPATION: 1.74,
        PRESSURE: 0.39,
        CURL: 1,
        SPLAT_RADIUS: 0.03,            // fine tentacles and plankton; the bells keep their own size
        BLOOM: !isMobile(),            // bioluminescence wants a glow; phones skip the cost
        BLOOM_INTENSITY: 0.45,
        BLOOM_THRESHOLD: 0.45,
        SUNRAYS: false,                // sunrays scramble the up-direction
        SUNRAYS_WEIGHT: 0.6,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
    BLINK: {
        _trajectory: 'BLINK',           // drops falling into a pond on the beat
        _palette: { mode: 'SINGLE', singleHue: 0.59, singleRange: 0.06 },     // the pond at dusk: deep blue, pale where it catches the light (MONO: silver on black)
        DENSITY_DISSIPATION: 3.5,      // the spark where a drop lands is gone at once
        VELOCITY_DISSIPATION: 0.7,     // the drops do not push the fluid: the pond has its own waves (see WATER)
        PRESSURE: 0.85,                // mid — incompressible water-surface feel
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.55,
        BLOOM_THRESHOLD: 0.55,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.5,
        SHADING: true,
        BRIGHTNESS: 1.8,
        HIGHLIGHTS: 0.6,
    },
    VORTEX: {
        _trajectory: 'VORTEX',          // a galaxy that winds in a new arm on every kick
        _palette: { mode: 'SINGLE', singleHue: 0.74, singleRange: 0.22 }, // violet galaxy
        DENSITY_DISSIPATION: 3.2,      // an arm fades as it is wound in, by the time the next one comes
        VELOCITY_DISSIPATION: 0.5,     // each kick spins the whirlpool up, and it slows between them
        PRESSURE: 0.85,
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.7,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.6,
        SHADING: true,
        BRIGHTNESS: 1.6,
        HIGHLIGHTS: 0.3,
    },
    KALEIDO: {
        _trajectory: 'KALEIDO',         // a mandala drawn ring by ring on the beat
        _palette: { mode: 'FULL' },    // rainbow petals
        DENSITY_DISSIPATION: 3.5,
        VELOCITY_DISSIPATION: 0.4,
        PRESSURE: 0.8,
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.7,
        BLOOM_THRESHOLD: 0.55,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.6,
        SHADING: true,
        BRIGHTNESS: 3.5,
        HIGHLIGHTS: 0.3,
    },
    COMET: {
        _trajectory: 'COMET',           // a meteor shower, a meteor on every kick
        _palette: { mode: 'SINGLE', singleHue: 0.08, singleRange: 0.08 }, // golden-orange fire
        _look: [-0.45, 0.2],
        DENSITY_DISSIPATION: 3.5,
        VELOCITY_DISSIPATION: 1.3,     // push is local & transient — clean streaks, no soup
        PRESSURE: 0.7,
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.9,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.6,
        SHADING: true,
        BRIGHTNESS: 2.6,
        HIGHLIGHTS: 0.8,
    },
    PULSE: {
        _trajectory: 'PULSE',           // rings out on the kick, in on the snare
        _palette: { mode: 'SINGLE', singleHue: 0.55, singleRange: 0.12 }, // electric cyan
        DENSITY_DISSIPATION: 3.5,
        VELOCITY_DISSIPATION: 1.1,     // shockwave travels briefly, then stills
        PRESSURE: 0.9,
        CURL: 1,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.8,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.5,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
    BOUNCE: {
        _trajectory: 'BOUNCE',          // drops that leap out of a ring of liquid, each at its own pace
        _palette: { mode: 'FULL' },     // once round the colour wheel
        _look: [-1, 0],                 // the mirrors see one end of the ring, where its front and its back come together
        DENSITY_DISSIPATION: 2.8,
        VELOCITY_DISSIPATION: 1.4,      // the mist drifts a little and settles
        PRESSURE: 0.8,
        CURL: 6,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.4,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.5,
        SHADING: false,                 // light, not relief
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
    SHANSHUI: {
        _trajectory: 'SHANSHUI',        // mountains in ink on paper, raised by the drums
        _palette: { mode: 'SINGLE', singleHue: 0.53, singleRange: 0.06 },     // black ink with a breath of indigo (FULL: mineral blue and green)
        DENSITY_DISSIPATION: 0.9,       // the fluid is the mist, and lingers
        VELOCITY_DISSIPATION: 0.8,
        PRESSURE: 0.8,
        CURL: 8,
        SPLAT_RADIUS: 0.3,
        BLOOM: false,
        BLOOM_INTENSITY: 0.4,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.5,
        SHADING: false,
        BRIGHTNESS: 1,                  // how strong the ink is
        HIGHLIGHTS: 0.6,
    },
    MIX: {
        _trajectory: 'MIX',            // two or three effects at once, each in its own colours
        _palette: { mode: 'FULL' },
        DENSITY_DISSIPATION: 3.4,      // several effects draw at once: let each fade a little sooner
        VELOCITY_DISSIPATION: 1.0,
        PRESSURE: 0.8,
        CURL: 2,
        SPLAT_RADIUS: 0.3,
        BLOOM: !isMobile(),
        BLOOM_INTENSITY: 0.3,
        BLOOM_THRESHOLD: 0.5,
        SUNRAYS: false,
        SUNRAYS_WEIGHT: 0.5,
        SHADING: true,
        BRIGHTNESS: 1,
        HIGHLIGHTS: 0.6,
    },
};

let currentPresetName = 'FLOW';

function applyPreset (name) {
    const p = PRESETS[name];
    if (!p) return;
    currentPresetName = name;
    for (const k in p) {
        if (k.startsWith('_')) continue;   // meta keys (e.g. _trajectory, _palette)
        config[k] = p[k];
    }
    if (p._trajectory) currentTrajectory = p._trajectory;
    if (p._palette) Object.assign(PALETTE, p._palette);
    updateKeywords();
    // Reflect in UI
    document.querySelectorAll('.modes button').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === name);
    });
}

// ============================================================
// SETTINGS PANEL
// Schema-driven sliders, toggles, selects and color pickers
// that mutate `config` (fluid) and `AUDIO` (audio mapping) live.
// ============================================================

function rgbToHex (c) {
    const h = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(c.r) + h(c.g) + h(c.b);
}

function hexToRgb (hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) return { r: 0, g: 0, b: 0 };
    return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

// ============================================================
// i18n — English ↔ Chinese
// English source text IS the lookup key. STRINGS.zh maps it to Chinese.
// Missing keys fall back to English. t(s, vars) handles {placeholder}
// interpolation so the same site works for both languages.
// ============================================================

let currentLang = 'en';
try {
    const saved = localStorage.getItem('swirl-lang');
    if (saved === 'en' || saved === 'zh') currentLang = saved;
    else if ((navigator.language || '').toLowerCase().startsWith('zh')) currentLang = 'zh';
} catch (_) {}

const STRINGS = {
    en: {
        // Semantic keys (not natural English) need an explicit en value
        // because t() falls back to the key itself when no translation exists.
        'device.foot': 'Don\'t see your app? Install a virtual audio cable<br>(<a href="https://vb-audio.com/Cable/" target="_blank" rel="noopener">VB-Cable</a> on Windows, <a href="https://github.com/ExistentialAudio/BlackHole" target="_blank" rel="noopener">BlackHole</a> on macOS) and route the app to it.',
    },
    zh: {
        // ── Tab labels / toggles ────────────────────────────────
        'Settings': '设置',
        'present': '展示',
        'autoplay': '自动播放',
        'surround': '环绕',
        'handscroll': '长卷',
        'OFF': '关',
        'Flow': '流彩',
        'Smoke': '烟雾',
        'Ink': '墨色',
        'Rainbow': '彩虹',
        'Aqua': '水母',
        'Blink': '涟漪',
        'Vortex': '漩涡',
        'Kaleido': '万花筒',
        'Comet': '流星',
        'Pulse': '脉冲',
        'Bounce': '跳珠',
        'Shanshui': '山水',
        'Mix': '混合',
        'None': '无',
        'Frost': '磨砂',
        'Dream': '梦境',
        'Grain': '颗粒',
        'Vignette': '暗角',
        'Halftone': '半调',
        'Dither': '抖动',
        'Reeded': '凹槽',
        'Ripple': '波纹',
        'Pebbled': '鹅卵石',
        'Diamond': '菱形',
        'Molten': '熔融',
        'Classic': '默认',
        'Chrome': '液态铬',
        'Oil': '油膜',
        'Paper': '宣纸',
        'Plain': '原样',
        'Mirror': '镜像',
        'Push in': '向前推进',

        // ── Handscroll ──────────────────────────────────────────
        'Handscroll': '长卷',
        'Close': '关闭',
        'Save picture': '保存图片',
        'Paint an audio file': '画一个音频文件',
        'Begin a new one now': '从现在重新开始',
        'Near mountains: bass. Far ones: treble. A red sun: the drums come back. Wild geese: another minute has passed.':
            '近山是低音，远山是高音。红日升在鼓重新进来的地方，每过一分钟飞过一行雁。',
        'Near mountains: bass. Far ones: treble. A full moon: the drums come back. Wild geese: another minute has passed.':
            '近山是低音，远山是高音。圆月升在鼓重新进来的地方，每过一分钟飞过一行雁。',
        'That is longer than 15 minutes. Play it instead, and it is painted as it goes by.':
            '这个文件超过 15 分钟。直接播放它，长卷会边放边画。',
        'Nothing heard yet. Play some music, and it is painted from left to right as it goes by; or pick an audio file, and the whole song is painted at once.':
            '还没有听到声音。放一首歌，它会从左到右一点点画出来；也可以选一个音频文件，一次画完整首。',
        'This graphics card cannot paint it.': '这台设备的显卡画不了长卷。',
        'Couldn’t read that file.': '读不了这个文件。',
        'The Android app can’t save pictures yet. In the browser it works.': '安卓 App 里还不能保存图片，用浏览器打开网站就可以。',
        'Listening…': '正在听…',
        'Reading…': '正在读…',
        'Painting…': '正在画…',
        'Ready: tap to share': '画好了，点一下分享',

        // ── Source picker / overlay ─────────────────────────────
        'Audio-reactive fluid simulation. Enable your microphone to begin.':
            '音频驱动的流体模拟。开启麦克风即可开始。',
        'Microphone': '麦克风',
        'Use the default system microphone': '使用默认系统麦克风',
        'Browser tab / system audio': '浏览器标签 / 系统音频',
        'System audio': '系统声音',
        'Everything this computer is playing': '这台电脑正在播放的一切',
        'On a Mac: play it into BlackHole, then pick BlackHole under Audio interface': 'Mac 上：先把声音送进 BlackHole，再在「声卡 / 乐器」里选 BlackHole',
        'Pick the monitor of your speakers under Audio interface': '在「声卡 / 乐器」里选择扬声器的监听（Monitor）输入',
        'Pick a tab or share your screen with audio': '选择一个标签页或共享带音频的屏幕',
        'Audio file': '音频文件',
        'MP3, WAV, OGG — plays on loop': 'MP3, WAV, OGG — 循环播放',
        'Choose audio input': '选择音频输入',
        'Choose MIDI input': '选择 MIDI 输入',
        'All MIDI inputs': '全部 MIDI 输入',
        'No MIDI inputs found.': '没有找到 MIDI 输入。',
        'Audio interface / instrument': '声卡 / 乐器',
        'Pick the device, then the input each instrument is on': '选择声卡，再为每件乐器选它接的那一路输入',
        'MIDI instrument': 'MIDI 乐器',
        'Electronic drums, digital piano, keyboard': '电子鼓、数码钢琴、MIDI 键盘',
        'No MIDI in this browser — use Chrome or Edge on a computer': '此浏览器不支持 MIDI —— 请用电脑上的 Chrome 或 Edge',
        '+ Interface': '+ 声卡',
        '+ MIDI': '+ MIDI',
        'Input': '输入',
        'All': '全部',
        'Read as': '识别为',
        'Drums': '鼓组',
        'Keys': '键盘',
        'In Mix': '混合中的效果',
        'All (stereo)': '全部（立体声）',
        'Pan': '声像',
        'L': '左',
        'R': '右',
        'C': '中',
        'With Surround on, Pan puts a source on the left or the right of the screen.': '开着「环绕」时，「声像」把这路音源的画面移到屏幕的左边或右边。',
        'Surround': '环绕',
        'Surround contrast': '环绕对比度',
        'Surround spread': '环绕铺开',
        'How much of what sits in the middle is played at the sides too: the kick and sustained sound at both sides, quieter; hats, notes and snares at one side and then the other. The main picture stays as it is. 0 = the sides show only what the recording itself puts left or right. Only matters with Surround on.':
            '居中的声音有多少也分给两侧：底鼓和持续的声音两侧同时有，比中间弱；镲、音符、军鼓一下在左、一下在右。主画面不受影响。0 = 两侧只画录音本身放在左右的声音。只在开着「环绕」时有用。',
        'Lays the picture out the way the sound is: the main picture in the middle, full size, and a smaller one at each side of it, mirror images of each other (on an upright screen: at the top and the bottom). The middle of the mix stays in the middle; what is more on the left or the right is drawn at that side; what is wide is drawn at both. When the whole sound moves to one side the main picture moves with it, and with nothing in the middle (a player on each side) the two sides share the screen. Surround spread plays the middle on the sides too, so a mono source fills the stage. Each source can be placed by hand with its Pan, in Sources.':
            '让画面按声音的位置排开：中间是主画面，全屏大小；两侧各有一个小一号的画面，互为镜像（竖屏时在上方和下方）。混音里居中的声音留在中间；偏左或偏右的画在那一侧；很宽的声音两侧都画。整体声音移到一边时，主画面跟着移过去；中间没有声音、左右各有一件乐器时，两侧各占半屏。「环绕铺开」会把居中的声音也分给两侧，所以单声道音源也能铺满舞台。每路音源可以在「音源」里用「声像」手动摆位置。',
        'How small a level difference between left and right already puts a sound on one side. LOW = only what is mixed hard left or right leaves the middle. HIGH = a slight lean is enough. Only matters with Surround on.':
            '左右声道相差多少，就算声音在一边。低 = 只有混到最左或最右的声音才离开中间。高 = 稍微偏一点就够。只在开着「环绕」时有用。',
        'Auto': '自动',
        'In Mix, each source can play an effect of its own.': '在「混合」里，每路音源可以各自驱动一种效果。',
        'This browser has no MIDI. Use Chrome or Edge on a computer — Safari doesn’t support it.': '这个浏览器不支持 MIDI。请用电脑上的 Chrome 或 Edge（Safari 不支持）。',
        'No MIDI instrument found. Connect it by USB (or through a MIDI interface), switch it on and try again.': '没有找到 MIDI 乐器。用 USB（或 MIDI 接口）连好、打开电源后再试。',
        'MIDI access was blocked. Click the 🔒 icon in the address bar, allow MIDI devices, then try again.': 'MIDI 访问被拦截了。点地址栏的 🔒，允许 MIDI 设备后再试。',
        '[← ] Back': '[← ] 返回',
        'device.foot': '看不到您的应用?安装虚拟音频线<br>(Windows 使用 <a href="https://vb-audio.com/Cable/" target="_blank" rel="noopener">VB-Cable</a>,macOS 使用 <a href="https://github.com/ExistentialAudio/BlackHole" target="_blank" rel="noopener">BlackHole</a>)然后将应用路由到它。',

        // ── Status / hint messages ──────────────────────────────
        'Not supported in this browser — try Chrome or Edge': '此浏览器不支持 — 请试用 Chrome 或 Edge',
        'Not on phones and tablets — this needs a computer': '手机和平板上用不了，需要在电脑上',
        'Safari can’t capture tab / system audio — use Chrome or Edge, or add an audio file.':
            'Safari 无法捕获标签页 / 系统音频 —— 请改用 Chrome 或 Edge,或添加音频文件。',
        'Loading devices…': '加载设备中…',
        'Microphone permission denied — needed to list devices.': '麦克风权限被拒绝 — 列出设备需要权限。',
        'Could not list audio devices.': '无法列出音频设备。',
        'No audio inputs found.': '未找到音频输入设备。',
        'Requesting…': '请求中…',
        'This browser does not support tab / system audio capture.': '此浏览器不支持标签 / 系统音频捕获。',
        'No audio captured. Check "Share audio" when picking the source.': '未捕获到音频。选择源时请勾选"共享音频"。',
        'No audio in that share. On a Mac, choose a browser TAB (not a window or the screen) and tick "Also share tab audio".':
            '这次共享没有音频。Mac 上只有共享浏览器"标签页"才带声音(窗口 / 整个屏幕都不行),选标签页并勾选"同时共享标签页音频"。',
        'Permission denied. Allow access in your browser and try again.': '权限被拒绝。请在浏览器中允许访问后重试。',
        'Microphone needs HTTPS or localhost. This page is on neither, so the browser blocks it. Open the HTTPS link or run a local server.':
            '麦克风需要 HTTPS 或 localhost。本页两者都不是,所以被浏览器屏蔽。请打开 HTTPS 链接,或用本地服务器运行。',
        'This browser blocks microphone access. If you opened the link inside an app (WeChat, etc.), tap ⋯ and "Open in browser" — use Chrome, Edge or Safari.':
            '此浏览器禁用了麦克风访问。如果你是在 App 内(如微信)打开的链接,请点右上角 ⋯ 选择"在浏览器打开" —— 用 Chrome、Edge 或 Safari。',
        'Microphone access is blocked for this site. Chrome/Edge: click the 🔒 icon in the address bar and allow Microphone. Safari: menu Safari → Settings → Websites → Microphone → Allow; also check macOS System Settings → Privacy & Security → Microphone. Then reload.':
            '此网站的麦克风访问已被拦截。Chrome/Edge:点击地址栏 🔒 图标,允许麦克风。Safari:菜单 Safari → 设置 → 网站 → 麦克风 → 允许;并检查 macOS 系统设置 → 隐私与安全性 → 麦克风。然后刷新页面。',
        'Tap the Microphone button below to start — the browser only turns the mic on after you tap.':
            '请点击下方的"麦克风"按钮开始 —— 浏览器只有在你点击之后才会开启麦克风。',
        // ── Mixer ───────────────────────────────────────────────
        'Sources': '音源',
        '+ Mic': '+ 麦克风',
        '+ System': '+ 系统',
        '+ File': '+ 文件',
        'No sources yet.': '还没有音源。',
        'Mute': '静音',
        'Remove': '移除',
        'All sources removed. Add one to begin.': '已移除全部音源。添加一个即可开始。',
        'No microphone found. Connect one and click Microphone to retry.':
            '未找到麦克风。请接入麦克风后,点击"麦克风"重试。',
        'The microphone is in use by another app. Close it and click Microphone to retry.':
            '麦克风正被其他应用占用。请关闭该应用后,点击"麦克风"重试。',
        'This browser can’t capture live mic / system audio (common in embedded preview browsers). Add an audio File instead, or open the page in Chrome / Edge / Safari.':
            '此浏览器无法捕获实时麦克风 / 系统音频(内置预览浏览器常见)。请改用"文件"音源,或在 Chrome / Edge / Safari 中打开本页。',
        'Screen / tab share was cancelled or denied. Click + System again and remember to tick "Share audio".':
            '屏幕 / 标签共享被取消或拒绝。请再次点击"+ 系统",并记得勾选"共享音频"。',
        'Couldn’t play that file. Tap + File and pick an audio file again.':
            '无法播放该文件。请点击"+ 文件"重新选择一个音频文件。',
        'That audio file format isn’t supported. Try MP3, WAV or OGG.':
            '不支持该音频格式。请改用 MP3、WAV 或 OGG。',
        'That device is no longer available. Pick another.': '此设备不再可用。请选择其他设备。',
        'Failed to start source. See console for details.': '源启动失败。详情请查看控制台。',
        "Microphone didn't start. Click Microphone to retry, or check that the site is on HTTPS and microphone access is allowed.":
            '麦克风未启动。点击"麦克风"重试,或检查站点是否为 HTTPS 且已允许麦克风访问。',

        // ── Panel sections + labels ─────────────────────────────
        'Simulation': '模拟',
        'Effects': '视觉效果',
        'Palette': '调色板',
        'Filter': '滤镜',
        'Glass displacement': '玻璃位移',
        'Audio → Fluid': '音频 → 流体',
        'Onset / Beat': '起音 / 节拍',
        'Playback': '控制',

        'Sim resolution': '模拟分辨率',
        'Dye resolution': '颜料分辨率',
        'Density diffusion': '密度扩散',
        'Velocity diffusion': '速度扩散',
        'Pressure': '压力',
        'Vorticity (curl)': '涡度 (旋转)',
        'Splat radius': '喷溅半径',

        'Brightness': '亮度',
        'Highlights': '高光',
        'Shading': '着色',
        'Bloom': '泛光',
        'Bloom intensity': '泛光强度',
        'Bloom threshold': '泛光阈值',
        'Sunrays': '光线',
        'Sunrays weight': '光线强度',
        'Background': '背景色',

        'Material': '材质',
        'DEFAULT': '默认',
        'CHROME': '液态铬',
        'OIL': '油膜',
        'PAPER': '宣纸',
        'Relief': '起伏',
        'Tint': '染色',

        'Composition': '构图',
        'PLAIN': '原样',
        'MIRROR': '镜像',
        'PUSH': '向前推进',
        'Mirrors': '镜面数',
        'Composition speed': '构图速度',
        'Flowing changes': '流动换场',
        'Build-up': '高潮前蓄力',
        'A new mode, filter, material or composition flows in over the old picture and washes it off, and has done so as a beat falls, on the first one of a bar if that is near enough. Off = it changes at once.':
            '换模式、滤镜、材质或构图时，新画面流进来把旧画面冲走，正好在一拍落下时流完；小节第一拍离得够近时，就落在第一拍。关掉就立刻切换。',
        'What the picture does ahead of a drop. While the kick is away and the music grows, it draws together towards the middle and darkens; as the drums come back it lets go all at once. Higher = drawn tighter, 0 = it does nothing until the drop.':
            '高潮来之前画面做什么。底鼓停下、音乐一点点往上走的时候，画面向中间收紧、变暗；鼓一回来就一下子放开。越高 = 收得越紧，0 = 高潮来了才有反应。',

        'Mode': '模式',
        'Base hue': '基础色相',
        'Hue range': '色相范围',
        'FULL': '全彩',
        'SINGLE': '单色',
        'MONO': '黑白',

        'NONE': '无',
        'FROST': '磨砂',
        'DREAM': '梦境',
        'GRAIN': '颗粒',
        'VIGNETTE': '暗角',
        'HALFTONE': '半调',
        'ASCII': '字符画',
        'DITHER': '抖动',
        'REEDED': '凹槽',
        'RIPPLE': '波纹',
        'PEBBLED': '鹅卵石',
        'DIAMOND': '菱形',
        'MOLTEN': '熔融',
        'Filter intensity': '滤镜强度',
        'Filter scale': '滤镜尺度',

        'Frequency X': '频率 X',
        'Frequency Y': '频率 Y',
        'Octaves': '噪声层数',
        'Seed': '随机种子',
        'Glass blur': '玻璃模糊',

        'Trajectory': '轨迹',
        'RANDOM': '随机',
        'MIX': '混合',
        'ANCHORS': '锚点',
        'LISSAJOUS': '利萨如',
        'ORBIT': '轨道',
        'SINE_WAVE': '正弦波',
        'SMOKE': '烟雾',
        'INK': '墨色',
        'RAINBOW': '彩虹',
        'AQUA': '水母',
        'BLINK': '涟漪',
        'VORTEX': '漩涡',
        'KALEIDO': '万花筒',
        'COMET': '流星',
        'PULSE': '脉冲',
        'BOUNCE': '跳珠',
        'SHANSHUI': '山水',
        'Band threshold': '频段阈值',
        'Splat force': '喷溅力度',
        'Volume gain': '音量增益',
        'Color gain': '颜色增益',
        'Color knee': '颜色弯曲点',
        'Volume compress': '音量压缩',
        'Energy curve': '能量曲线',
        'Anchor wobble': '锚点抖动',

        'Sensitivity': '灵敏度',
        'Cooldown (ms)': '冷却 (ms)',
        'Burst base': '爆发基础',
        'Burst gain': '爆发增益',

        'Paused': '暂停',
        'Random splats': '随机喷溅',
        'Reset preset': '重置预设',
        'Save as default': '保存为默认',
        'Reset to factory': '恢复出厂',
        'Copy settings as JSON': '复制设置为 JSON',
        'Export to file': '导出为文件',
        'Import settings': '导入设置',
        'Saved ✓': '已保存 ✓',
        'Copied ✓': '已复制 ✓',
        'Exported ✓': '已导出 ✓',
        'Imported ✓': '已导入 ✓',
        'Bad file': '文件无效',
        'See console': '查看控制台',

        // ── Tooltips ────────────────────────────────────────────
        'Grid resolution of the velocity-field simulation. Higher = finer motion detail, more GPU cost. Changing rebuilds framebuffers.':
            '速度场模拟的网格分辨率。越高 = 运动细节越精细,GPU 开销越大。改动会重建帧缓冲。',
        'Resolution of the color (dye) texture. Higher = crisper colors, more VRAM. Changing rebuilds framebuffers.':
            '颜料(染料)纹理的分辨率。越高 = 颜色越锐利,显存占用越大。改动会重建帧缓冲。',
        'How quickly the color fades. 0 = colors stay forever, 4 = vanish almost instantly. Raise if the screen gets too saturated.':
            '颜色消散的速度。0 = 颜色永久保留,4 = 几乎瞬间消失。如果画面过饱和,调高此值。',
        'How quickly motion slows down. Higher = fluid quickly comes to rest, lower = momentum keeps swirling for ages.':
            '运动衰减的速度。越高 = 流体快速静止,越低 = 动量持续旋转许久。',
        'Strength of pressure projection — how strictly the fluid stays incompressible. Lower = soft puffy smoke, higher = liquid-like.':
            '压力投影的强度 — 流体保持不可压缩的严格程度。越低 = 蓬松烟雾感,越高 = 液体感。',
        'How much swirling is amplified. 0 = no eddies, 30+ = strong vortices. The signature "swirl" knob.':
            '旋转涡度的放大倍数。0 = 无涡流,30+ = 强烈漩涡。"漩涡"的核心调节。',
        'Size of each color injection. Small = pinpoint dots, large = broad smears.':
            '每次颜色注入的大小。小 = 精准点,大 = 宽阔涂抹。',

        'How bright the dye is shown. Every mode has its own value. Bright parts keep their shape and color however far this goes up.':
            '染料显示得多亮。每个模式都有自己的数值。调得再高,亮处也会保留形状和颜色。',
        'How far the very brightest parts pale towards white. 0 = they stay in full color.':
            '最亮的地方向白色靠近多少。0 = 始终保持原来的颜色。',
        'Adds fake lighting based on color gradients — makes the fluid look 3D. Off = flat, off-trippy.':
            '基于颜色梯度添加伪光照 — 使流体看起来立体。关闭 = 扁平。',
        'Glow halo around bright areas. Major visual punch but the main cause of whiteout on loud audio. Turn off if too blown out.':
            '明亮区域周围的光晕。视觉冲击力强但大音量下容易过曝。如果太亮可以关掉。',
        'Strength of the bloom glow. Lower if loud passages turn the screen white.':
            '泛光强度。如果大音量时画面变白,调低此值。',
        'Brightness above which bloom kicks in. Raise (toward 1) so only very bright spots glow.':
            '触发泛光的亮度阈值。调高(接近 1)则仅最亮的点会发光。',
        'God rays / volumetric light streaming from bright spots. Adds drama, also tends to whiteout on loud audio.':
            '从亮点散射的体积光线 / 神光。增加戏剧感,但大音量时容易过曝。',
        'Strength of the god rays.': '神光强度。',
        'Canvas background color. Tip: pure black (#000000) makes additive colors pop the most.':
            '画面背景色。提示:纯黑 (#000000) 让叠加颜色最鲜明。',

        'How the dye is turned into a picture. DEFAULT = glowing pigment (uses Shading, Bloom and Sunrays). CHROME = liquid metal: density becomes a surface that mirrors a studio environment. OIL = oil slick: iridescent interference colors follow the film thickness. CHROME and OIL ignore Shading, Bloom and Sunrays. PAPER = ink on xuan paper: the more dye, the more ink; Brightness sets how heavy it is. All of them combine with any filter and composition. SHANSHUI is on paper anyway; CHROME and OIL make it night there: mountains of silver, or of an oil film, under the moon.':
            '染料如何变成画面。默认 = 发光颜料(使用着色、泛光和光线)。液态铬 = 液态金属:密度变成反射摄影棚环境的表面。油膜 = 浮油:彩虹干涉色随膜厚变化。液态铬和油膜会忽略着色、泛光和光线。宣纸 = 宣纸上的彩墨:染料越多,墨越浓;用「亮度」调墨的浓淡。它们都可以与任意滤镜和构图叠加。山水本来就画在宣纸上；选液态铬或油膜时那里入夜：月下的银色山峦，或是泛着油彩的山。',
        'CHROME / OIL only. How strongly density differences tilt the surface. 0 = flat mirror, higher = deeper ripples and sharper highlights.':
            '仅液态铬 / 油膜。密度差异使表面倾斜的程度。0 = 平面镜,越高 = 起伏越深、高光越锐利。',
        'CHROME / OIL only. How much of the palette color the surface keeps. 0 = pure silver / pure interference colors, 1 = fully tinted by the dye.':
            '仅液态铬 / 油膜。表面保留多少调色板颜色。0 = 纯银色 / 纯干涉色,1 = 完全染上染料的颜色。',

        'How the picture is laid out. PLAIN = as the mode draws it. MIRROR = seen through a kaleidoscope that turns slowly. PUSH = you fly into it: the whole picture keeps growing towards you, faster on every kick. Works with every mode, material and filter. In SHANSHUI, MIRROR is a lake in front of the mountains, and PUSH walks into them.':
            '画面怎样铺在屏幕上。原样 = 模式本来的样子。镜像 = 透过一个慢慢转动的万花镜看。向前推进 = 朝画面里飞:整个画面不断迎面放大,每个底鼓都会快一下。可与任意模式、材质和滤镜叠加。在山水里,镜像是山前的一片湖,向前推进是往山里走。',
        'MIRROR only. How many times the picture repeats round the middle, each time with its mirror image.':
            '仅镜像。画面绕中心重复多少次,每次都带着自己的镜像。',
        'How fast the mirrors turn, or how fast the picture comes towards you. 0 = the mirrors stand still / nothing moves.':
            '镜面转动的速度,或画面迎面而来的速度。0 = 镜面静止 / 画面不动。',

        'How splat colors are picked. FULL = each band uses its anchor hue, splats span the rainbow. SINGLE = every splat picks a hue around Base hue with ±Hue range jitter. MONO = saturation forced to 0, only brightness varies — black/white/grey.':
            '喷溅颜色的选择方式。全彩 = 每个频段使用各自的色相,跨越彩虹。单色 = 每次喷溅围绕基础色相在 ±色相范围内浮动。黑白 = 饱和度强制为 0,只有亮度变化。',
        'SINGLE mode only. 0 = red, 0.17 = yellow, 0.33 = green, 0.5 = cyan, 0.67 = blue, 0.83 = magenta. Loops back to red at 1.':
            '仅单色模式。0 = 红,0.17 = 黄,0.33 = 绿,0.5 = 青,0.67 = 蓝,0.83 = 品红。1 时回到红色。',
        'SINGLE mode only. ±jitter around Base hue. 0 = strict single color. 0.3+ = wide spectrum within one family. 0.5 = nearly full rainbow.':
            '仅单色模式。围绕基础色相的 ±抖动范围。0 = 严格单色,0.3+ = 同色系宽频谱,0.5 = 接近全彩虹。',

        'Post-processing over the fluid. CSS layer: FROST/DREAM (blur), GRAIN (film grain), VIGNETTE (dark corners). Shader: HALFTONE (print dots sized by brightness), ASCII (character grid), DITHER (1-bit pixels), REEDED (fluted glass). SVG glass displacement: RIPPLE (water), PEBBLED (small cobbles), DIAMOND (lattice/patterned), MOLTEN (large organic).':
            '流体之上的后期处理。CSS 层:磨砂/梦境(模糊)、颗粒(胶片颗粒)、暗角(边缘变暗)。着色器:半调(网点大小随亮度变化)、字符画(字符网格)、抖动(1-bit 像素)、凹槽(条纹玻璃)。SVG 玻璃位移:波纹(水)、鹅卵石(小石子)、菱形(格子/图案)、熔融(大型有机)。',
        'Strength of the active filter. FROST/DREAM: blur radius. GRAIN: opacity. VIGNETTE: darkness. HALFTONE: dot size. ASCII: how much image color is kept (all of it from 50 up, 0 = two-tone). DITHER: how much image color is kept (0 = two-tone). REEDED: refraction. Other glass modes: pixel-displacement scale (the main "depth" knob). Has no effect when filter is NONE.':
            '当前滤镜的强度。磨砂/梦境:模糊半径。颗粒:不透明度。暗角:暗度。半调:网点大小。字符画:保留多少画面颜色(50 及以上为全彩,0 = 双色)。抖动:保留多少画面颜色(0 = 双色)。凹槽:折射强度。其他玻璃类:像素位移幅度(主要的"深度"调节)。滤镜为"无"时不起作用。',
        'Feature size of the shader filters. HALFTONE: dot pitch. ASCII: character size. DITHER: pixel size. REEDED: flute width. Has no effect on the other filters.':
            '着色器滤镜的特征尺寸。半调:网点间距。字符画:字符大小。抖动:像素大小。凹槽:条纹宽度。对其他滤镜不起作用。',

        'Horizontal noise frequency for the glass texture. LOW (0.001) = wide bands, HIGH (0.1) = tight stripes. For vertical streaks, keep this 5–50× higher than Frequency Y.':
            '玻璃纹理的水平噪声频率。低 (0.001) = 宽条带,高 (0.1) = 紧密条纹。要做垂直条纹效果,保持此值比 Y 频率高 5-50 倍。',
        'Vertical noise frequency. Mirror of Frequency X. For pure vertical streaks, drop this near 0; for round pebble patterns, match Frequency X.':
            '垂直噪声频率。X 频率的镜像。纯垂直条纹将此值降到接近 0;圆形鹅卵石图案则与 X 频率匹配。',
        'How many noise octaves are layered. 1 = clean cellular pattern (good for DIAMOND), 3+ = increasingly organic / chaotic (good for RIPPLE).':
            '叠加的噪声层数。1 = 干净的细胞图案(适合菱形),3+ = 越来越有机 / 混乱(适合波纹)。',
        'Noise random seed. Drag to scrub through different texture variations of the same style. The pattern changes shape but keeps the same overall feel.':
            '噪声随机种子。拖动以浏览同一风格的不同纹理变体。图案形状会变化但整体感觉保持一致。',
        'Extra Gaussian blur layered on top of the displaced canvas. 0 = sharp glass, 2+ = thick frosted look. Mostly used by MOLTEN; great companion to all glass modes.':
            '叠加在位移后画面之上的额外高斯模糊。0 = 锐利玻璃,2+ = 厚磨砂感。主要用于熔融效果,也适合所有玻璃模式。',

        'Path that splats follow. RANDOM = a different effect every two bars, switched on the beat. MIX = two or three effects at once, one of them changing every four bars; with several sources, give each its own effect in Sources. ANCHORS = stationary anchors. LISSAJOUS = woven closed curves. ORBIT = concentric rings. SINE_WAVE = horizontal lanes. SMOKE = fog cannons fired by the drums. INK = brush strokes written on the beat. RAINBOW = a rainbow raised by every kick, a prism lit by the snare. AQUA = jellyfish that swim on the kick. BLINK = drops falling into a pond on the beat, their rings spreading and crossing. VORTEX = a galaxy that winds in a new arm on every kick. KALEIDO = a mandala drawn ring by ring on the beat. COMET = a meteor shower, a meteor on every kick. PULSE = rings out on the kick, in on the snare. BOUNCE = drops that leap out of a ring of liquid, each at its own pace and for its own notes. SHANSHUI = mountains in ink on paper: a near one rises on every kick, steep pillars on the snare, and the notes are the summits on the skyline.':
            '喷溅遵循的路径。随机 = 每两小节在节拍上换一种效果。混合 = 两三种效果同时出现,每四小节换掉其中一种；有多路音源时，可在「音源」里给每一路指定自己的效果。锚点 = 固定锚点。利萨如 = 编织闭合曲线。轨道 = 同心环。正弦波 = 水平轨道。烟雾 = 鼓点点燃的烟柱。墨色 = 踩着节拍写下的笔触。彩虹 = 每个底鼓升起一道彩虹,军鼓点亮一束棱镜光。水母 = 随底鼓游动的水母。涟漪 = 随节拍落进池塘的水滴，一圈圈涟漪扩散、交错。漩涡 = 每个底鼓卷入一条新旋臂的星系。万花筒 = 随节拍一圈圈画出的曼陀罗。流星 = 流星雨,每个底鼓一颗流星。脉冲 = 底鼓向外推出圆环,军鼓向内收拢。跳珠 = 从液体环里拔起的液滴，各有各的节奏，也各应各的音高。山水 = 宣纸上的水墨山水：每个底鼓拔起一座近山，军鼓立起一丛奇峰，旋律是天边的远山。',
        'Frequency bands quieter than this are ignored. Raise to filter background noise (room hum, faint mic pickup).':
            '低于此阈值的频段会被忽略。调高以过滤背景噪声(房间嗡嗡声、微弱的麦克风拾音)。',
        'How hard each frame pushes the fluid. Higher = more violent motion. The main "intensity" knob.':
            '每帧推动流体的力度。越高 = 运动越剧烈。主要的"强度"调节。',
        'How much overall volume amplifies the force. 0 = volume ignored, only per-band energy matters.':
            '整体音量放大力度的程度。0 = 忽略音量,只考虑各频段的能量。',
        'Upper limit of per-splat color brightness. The screen can never get brighter than this per splat — bumper against whiteout.':
            '单次喷溅颜色亮度的上限。每次喷溅的亮度不会超过此值 — 防过曝的保护。',
        'Soft-clip steepness for per-splat brightness. Higher = approaches Color gain faster (more linear), lower = gentler ramp.':
            '单次喷溅亮度的软裁陡度。越高 = 接近颜色增益的速度越快(更线性),越低 = 过渡越平缓。',
        'Loud passages dim each splat (force unchanged). Anti-whiteout. 0 = no compression, 2+ = aggressive ducking on loud sections.':
            '大音量段落降低每次喷溅的亮度(力度不变)。防过曝。0 = 不压缩,2+ = 大音量时强烈抑制。',
        'Exponent applied to band energy. >1 = punchier (quiet quieter, loud louder). <1 = compressed dynamics.':
            '应用于频段能量的指数。>1 = 更有力(安静更安静,大声更大声)。<1 = 动态范围压缩。',
        "For RANDOM trajectory only — how much each band's splat point drifts over time. 0 = pinned points, 0.2 = roaming.":
            '仅"随机"轨迹生效 — 每个频段喷溅点随时间漂移的幅度。0 = 固定点,0.2 = 自由游走。',

        'Spectral flux must exceed its rolling average × this to fire an onset. Lower = catches every flicker, higher = only real beats.':
            '频谱通量必须超过滚动均值 × 此值才触发起音。越低 = 捕捉每一次闪烁,越高 = 仅真正的节拍。',
        'Minimum gap between consecutive onsets. Raise to prevent machine-gun bursts on busy music. The nine modes follow each drum on its own and use a fraction of this gap.':
            '相邻起音之间的最小间隔。调高以防止繁忙音乐中连发爆炸。九个模式分别跟随每种鼓,各自只用这个间隔的一部分。',
        'Baseline number of splats per onset, regardless of volume. In the nine modes: how big every hit is drawn.':
            '每次起音的基础喷溅数,与音量无关。在九个模式中:每次击打画得多大。',
        'Extra splats per onset added by volume. Big rooms get fat bursts; quiet onsets stay light. In the nine modes: how much louder passages enlarge the hits.':
            '每次起音根据音量额外增加的喷溅数。大场景获得厚重爆发,安静起音保持轻盈。在九个模式中:响亮段落把击打放大多少。',

        'Freeze the simulation. Splats keep being injected but motion stops. Shortcut: P key.':
            '冻结模拟。喷溅继续注入但运动停止。快捷键:P。',
        'Manually fire a multi-splat burst. Useful when testing visuals without audio. Shortcut: Space.':
            '手动触发多重喷溅爆发。无音频测试视觉时有用。快捷键:空格。',
        'Restore all Simulation + Effects values to the current mode preset. Audio knobs are not touched.':
            '将所有模拟 + 视觉效果值恢复到当前模式预设。音频调节不变。',
        'Persist every current panel value (fluid + audio + trajectory + filter + glass) to this browser. Next page load will start from this snapshot instead of the factory DEFAULT.':
            '将当前面板所有值(流体 + 音频 + 轨迹 + 滤镜 + 玻璃)持久化到此浏览器。下次加载将从此快照开始,而非出厂默认。',
        'Clear the saved snapshot from this browser and reload. Page will come back up with the factory defaults.':
            '清除此浏览器中保存的快照并重新加载。页面将以出厂默认设置重新启动。',
        'Copy the current panel state to your clipboard as a JSON object. Use this to share a configuration or paste into source code as a new factory default.':
            '将当前面板状态作为 JSON 对象复制到剪贴板。用于分享配置或作为新出厂默认粘贴到源代码。',
        'Download the current panel state as swirl-settings.json. Unlike "Save as default" (this browser only), the file works across devices, browsers and after clearing site data — re-load it any time with "Import settings".':
            '将当前面板状态下载为 swirl-settings.json 文件。与"保存为默认"(仅限本浏览器)不同,该文件可跨设备、跨浏览器、清除站点数据后仍可用 —— 随时用"导入设置"重新载入。',
        'Load a swirl-settings.json file exported earlier (or shared by someone else) and apply every value immediately. Tip: follow with "Save as default" to keep it on the next page load.':
            '载入此前导出(或他人分享)的 swirl-settings.json 文件并立即应用全部数值。提示:之后点"保存为默认"即可在下次加载时保留。',
    },
};

function t (s, vars) {
    // Per-lang override first, then English override, then the source string itself.
    const lang = STRINGS[currentLang];
    let out = (lang && lang[s]) || (STRINGS.en && STRINGS.en[s]) || s;
    if (vars) for (const k in vars) out = out.split('{' + k + '}').join(vars[k]);
    return out;
}

function applyLanguage () {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
        el.innerHTML = t(el.dataset.i18nHtml);
    });
    // mic-label: shows t('OFF') only when in disconnected state (marked by data-off)
    const micLabel = document.getElementById('mic-label');
    if (micLabel && micLabel.hasAttribute('data-off')) micLabel.textContent = t('OFF');
    // Re-render panel so labels/tips re-translate
    if (typeof buildSettingsPanel === 'function') {
        buildSettingsPanel();
        if (typeof refreshPanel === 'function') refreshPanel();
    }
    // Re-render the mixer so its labels (Sources / Mute / add buttons) re-translate
    if (window.__renderMixer) window.__renderMixer();
    // Highlight active lang option
    document.querySelectorAll('.lang-opt').forEach(b => {
        b.classList.toggle('active', b.dataset.lang === currentLang);
    });
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
}

function setLanguage (lang) {
    if (lang !== 'en' && lang !== 'zh' || lang === currentLang) return;
    currentLang = lang;
    try { localStorage.setItem('swirl-lang', lang); } catch (_) {}
    applyLanguage();
}

const PANEL_SCHEMA = [
    {
        title: 'Simulation',
        items: [
            { type: 'select', label: 'Sim resolution',  options: [32, 64, 128, 256],
              tip: 'Grid resolution of the velocity-field simulation. Higher = finer motion detail, more GPU cost. Changing rebuilds framebuffers.',
              get: () => config.SIM_RESOLUTION, set: v => { config.SIM_RESOLUTION = +v; initFramebuffers(); } },
            { type: 'select', label: 'Dye resolution',  options: [128, 256, 512, 1024],
              tip: 'Resolution of the color (dye) texture. Higher = crisper colors, more VRAM. Changing rebuilds framebuffers.',
              get: () => config.DYE_RESOLUTION, set: v => { config.DYE_RESOLUTION = +v; initFramebuffers(); } },
            { type: 'range',  label: 'Density diffusion',  min: 0,    max: 4,    step: 0.01,
              tip: 'How quickly the color fades. 0 = colors stay forever, 4 = vanish almost instantly. Raise if the screen gets too saturated.',
              get: () => config.DENSITY_DISSIPATION, set: v => config.DENSITY_DISSIPATION = +v },
            { type: 'range',  label: 'Velocity diffusion', min: 0,    max: 4,    step: 0.01,
              tip: 'How quickly motion slows down. Higher = fluid quickly comes to rest, lower = momentum keeps swirling for ages.',
              get: () => config.VELOCITY_DISSIPATION, set: v => config.VELOCITY_DISSIPATION = +v },
            { type: 'range',  label: 'Pressure',           min: 0,    max: 1,    step: 0.01,
              tip: 'Strength of pressure projection — how strictly the fluid stays incompressible. Lower = soft puffy smoke, higher = liquid-like.',
              get: () => config.PRESSURE, set: v => config.PRESSURE = +v },
            { type: 'range',  label: 'Vorticity (curl)',   min: 0,    max: 50,   step: 1,
              tip: 'How much swirling is amplified. 0 = no eddies, 30+ = strong vortices. The signature "swirl" knob.',
              get: () => config.CURL, set: v => config.CURL = +v },
            { type: 'range',  label: 'Splat radius',       min: 0.01, max: 1,    step: 0.01,
              tip: 'Size of each color injection. Small = pinpoint dots, large = broad smears.',
              get: () => config.SPLAT_RADIUS, set: v => config.SPLAT_RADIUS = +v },
        ],
    },
    {
        title: 'Effects',
        items: [
            { type: 'range',  label: 'Brightness',       min: 0.1, max: 10, step: 0.05,
              tip: 'How bright the dye is shown. Every mode has its own value. Bright parts keep their shape and color however far this goes up.',
              get: () => config.BRIGHTNESS, set: v => config.BRIGHTNESS = +v },
            { type: 'range',  label: 'Highlights',       min: 0,   max: 1, step: 0.01,
              tip: 'How far the very brightest parts pale towards white. 0 = they stay in full color.',
              get: () => config.HIGHLIGHTS, set: v => config.HIGHLIGHTS = +v },
            { type: 'toggle', label: 'Shading',
              tip: 'Adds fake lighting based on color gradients — makes the fluid look 3D. Off = flat, off-trippy.',
              get: () => config.SHADING, set: v => { config.SHADING = v; updateKeywords(); } },
            { type: 'toggle', label: 'Bloom',
              tip: 'Glow halo around bright areas. Major visual punch but the main cause of whiteout on loud audio. Turn off if too blown out.',
              get: () => config.BLOOM, set: v => { config.BLOOM = v; updateKeywords(); } },
            { type: 'range',  label: 'Bloom intensity',  min: 0.1, max: 2, step: 0.01,
              tip: 'Strength of the bloom glow. Lower if loud passages turn the screen white.',
              get: () => config.BLOOM_INTENSITY, set: v => config.BLOOM_INTENSITY = +v },
            { type: 'range',  label: 'Bloom threshold',  min: 0,   max: 1, step: 0.01,
              tip: 'Brightness above which bloom kicks in. Raise (toward 1) so only very bright spots glow.',
              get: () => config.BLOOM_THRESHOLD, set: v => config.BLOOM_THRESHOLD = +v },
            { type: 'toggle', label: 'Sunrays',
              tip: 'God rays / volumetric light streaming from bright spots. Adds drama, also tends to whiteout on loud audio.',
              get: () => config.SUNRAYS, set: v => { config.SUNRAYS = v; updateKeywords(); } },
            { type: 'range',  label: 'Sunrays weight',   min: 0.3, max: 1, step: 0.01,
              tip: 'Strength of the god rays.',
              get: () => config.SUNRAYS_WEIGHT, set: v => config.SUNRAYS_WEIGHT = +v },
            { type: 'color',  label: 'Background',
              tip: 'Canvas background color. Tip: pure black (#000000) makes additive colors pop the most.',
              get: () => rgbToHex(config.BACK_COLOR), set: v => config.BACK_COLOR = hexToRgb(v) },
        ],
    },
    {
        title: 'Material',
        items: [
            { type: 'select', label: 'Material',
              options: MATERIALS,
              tip: 'How the dye is turned into a picture. DEFAULT = glowing pigment (uses Shading, Bloom and Sunrays). CHROME = liquid metal: density becomes a surface that mirrors a studio environment. OIL = oil slick: iridescent interference colors follow the film thickness. CHROME and OIL ignore Shading, Bloom and Sunrays. PAPER = ink on xuan paper: the more dye, the more ink; Brightness sets how heavy it is. All of them combine with any filter and composition. SHANSHUI is on paper anyway; CHROME and OIL make it night there: mountains of silver, or of an oil film, under the moon.',
              get: materialName,
              set: v => changeScene(() => { config.MATERIAL = v; applyMaterial(); }, 'LEFT') },
            { type: 'range', label: 'Relief', min: 0, max: 12, step: 0.1,
              tip: 'CHROME / OIL only. How strongly density differences tilt the surface. 0 = flat mirror, higher = deeper ripples and sharper highlights.',
              get: () => config.MATERIAL_RELIEF, set: v => config.MATERIAL_RELIEF = +v },
            { type: 'range', label: 'Tint', min: 0, max: 1, step: 0.01,
              tip: 'CHROME / OIL only. How much of the palette color the surface keeps. 0 = pure silver / pure interference colors, 1 = fully tinted by the dye.',
              get: () => config.MATERIAL_TINT, set: v => config.MATERIAL_TINT = +v },
        ],
    },
    {
        title: 'Composition',
        items: [
            { type: 'select', label: 'Composition',
              options: COMPOSITIONS,
              tip: 'How the picture is laid out. PLAIN = as the mode draws it. MIRROR = seen through a kaleidoscope that turns slowly. PUSH = you fly into it: the whole picture keeps growing towards you, faster on every kick. Works with every mode, material and filter. In SHANSHUI, MIRROR is a lake in front of the mountains, and PUSH walks into them.',
              get: compositionName,
              set: v => changeScene(() => { config.COMPOSITION = v; applyComposition(); }, 'LEFT') },
            { type: 'range', label: 'Mirrors', min: 2, max: 12, step: 1,
              tip: 'MIRROR only. How many times the picture repeats round the middle, each time with its mirror image.',
              get: () => config.MIRRORS, set: v => config.MIRRORS = +v },
            { type: 'range', label: 'Composition speed', min: 0, max: 3, step: 0.05,
              tip: 'How fast the mirrors turn, or how fast the picture comes towards you. 0 = the mirrors stand still / nothing moves.',
              get: () => config.COMPOSITION_SPEED, set: v => config.COMPOSITION_SPEED = +v },
            { type: 'toggle', label: 'Flowing changes',
              tip: 'A new mode, filter, material or composition flows in over the old picture and washes it off, and has done so as a beat falls, on the first one of a bar if that is near enough. Off = it changes at once.',
              get: () => config.WASH, set: v => { config.WASH = v; } },
            { type: 'range', label: 'Build-up', min: 0, max: 1, step: 0.05,
              tip: 'What the picture does ahead of a drop. While the kick is away and the music grows, it draws together towards the middle and darkens; as the drums come back it lets go all at once. Higher = drawn tighter, 0 = it does nothing until the drop.',
              get: () => config.BUILD_UP, set: v => config.BUILD_UP = +v },
        ],
    },
    {
        title: 'Palette',
        items: [
            { type: 'select', label: 'Mode',
              options: ['FULL', 'SINGLE', 'MONO'],
              tip: 'How splat colors are picked. FULL = each band uses its anchor hue, splats span the rainbow. SINGLE = every splat picks a hue around Base hue with ±Hue range jitter. MONO = saturation forced to 0, only brightness varies — black/white/grey.',
              get: () => PALETTE.mode, set: v => { PALETTE.mode = v; } },
            { type: 'range', label: 'Base hue', min: 0, max: 1, step: 0.005,
              tip: 'SINGLE mode only. 0 = red, 0.17 = yellow, 0.33 = green, 0.5 = cyan, 0.67 = blue, 0.83 = magenta. Loops back to red at 1.',
              get: () => PALETTE.singleHue, set: v => { PALETTE.singleHue = +v; } },
            { type: 'range', label: 'Hue range', min: 0, max: 0.5, step: 0.005,
              tip: 'SINGLE mode only. ±jitter around Base hue. 0 = strict single color. 0.3+ = wide spectrum within one family. 0.5 = nearly full rainbow.',
              get: () => PALETTE.singleRange, set: v => { PALETTE.singleRange = +v; } },
        ],
    },
    {
        title: 'Filter',
        items: [
            { type: 'select', label: 'Filter',
              options: ['NONE', 'FROST', 'DREAM', 'GRAIN', 'VIGNETTE', 'HALFTONE', 'ASCII', 'DITHER', 'REEDED', 'RIPPLE', 'PEBBLED', 'DIAMOND', 'MOLTEN'],
              tip: 'Post-processing over the fluid. CSS layer: FROST/DREAM (blur), GRAIN (film grain), VIGNETTE (dark corners). Shader: HALFTONE (print dots sized by brightness), ASCII (character grid), DITHER (1-bit pixels), REEDED (fluted glass). SVG glass displacement: RIPPLE (water), PEBBLED (small cobbles), DIAMOND (lattice/patterned), MOLTEN (large organic).',
              get: () => filterState.name,
              set: v => changeScene(() => {
                  filterState.name = v;
                  if (isGlassFilter(v)) loadGlassPreset(v);
                  applyFilter();
                  refreshPanel();
              }, 'LEFT') },
            { type: 'range', label: 'Filter intensity', min: 0, max: 100, step: 1,
              tip: 'Strength of the active filter. FROST/DREAM: blur radius. GRAIN: opacity. VIGNETTE: darkness. HALFTONE: dot size. ASCII: how much image color is kept (all of it from 50 up, 0 = two-tone). DITHER: how much image color is kept (0 = two-tone). REEDED: refraction. Other glass modes: pixel-displacement scale (the main "depth" knob). Has no effect when filter is NONE.',
              get: () => filterState.intensity, set: v => { filterState.intensity = +v; applyFilter(); } },
            { type: 'range', label: 'Filter scale', min: 0, max: 100, step: 1,
              tip: 'Feature size of the shader filters. HALFTONE: dot pitch. ASCII: character size. DITHER: pixel size. REEDED: flute width. Has no effect on the other filters.',
              get: () => filterState.scale, set: v => { filterState.scale = +v; } },
        ],
    },
    {
        title: 'Glass displacement',
        items: [
            { type: 'range', label: 'Frequency X', min: 0.0005, max: 0.2, step: 0.0005,
              tip: 'Horizontal noise frequency for the glass texture. LOW (0.001) = wide bands, HIGH (0.1) = tight stripes. For vertical streaks, keep this 5–50× higher than Frequency Y.',
              get: () => filterState.freqX, set: v => { filterState.freqX = +v; applyFilter(); } },
            { type: 'range', label: 'Frequency Y', min: 0.0001, max: 0.2, step: 0.0005,
              tip: 'Vertical noise frequency. Mirror of Frequency X. For pure vertical streaks, drop this near 0; for round pebble patterns, match Frequency X.',
              get: () => filterState.freqY, set: v => { filterState.freqY = +v; applyFilter(); } },
            { type: 'range', label: 'Octaves', min: 1, max: 5, step: 1,
              tip: 'How many noise octaves are layered. 1 = clean cellular pattern (good for DIAMOND), 3+ = increasingly organic / chaotic (good for RIPPLE).',
              get: () => filterState.octaves, set: v => { filterState.octaves = +v; applyFilter(); } },
            { type: 'range', label: 'Seed', min: 0, max: 100, step: 1,
              tip: 'Noise random seed. Drag to scrub through different texture variations of the same style. The pattern changes shape but keeps the same overall feel.',
              get: () => filterState.seed, set: v => { filterState.seed = +v; applyFilter(); } },
            { type: 'range', label: 'Glass blur', min: 0, max: 8, step: 0.1,
              tip: 'Extra Gaussian blur layered on top of the displaced canvas. 0 = sharp glass, 2+ = thick frosted look. Mostly used by MOLTEN; great companion to all glass modes.',
              get: () => filterState.blur, set: v => { filterState.blur = +v; applyFilter(); } },
        ],
    },
    {
        title: 'Audio → Fluid',
        items: [
            { type: 'select', label: 'Trajectory',
              options: ['RANDOM', 'MIX', 'ANCHORS', 'LISSAJOUS', 'ORBIT', 'SINE_WAVE', 'SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE', 'BOUNCE', 'SHANSHUI'],
              tip: 'Path that splats follow. RANDOM = a different effect every two bars, switched on the beat. MIX = two or three effects at once, one of them changing every four bars; with several sources, give each its own effect in Sources. ANCHORS = stationary anchors. LISSAJOUS = woven closed curves. ORBIT = concentric rings. SINE_WAVE = horizontal lanes. SMOKE = fog cannons fired by the drums. INK = brush strokes written on the beat. RAINBOW = a rainbow raised by every kick, a prism lit by the snare. AQUA = jellyfish that swim on the kick. BLINK = drops falling into a pond on the beat, their rings spreading and crossing. VORTEX = a galaxy that winds in a new arm on every kick. KALEIDO = a mandala drawn ring by ring on the beat. COMET = a meteor shower, a meteor on every kick. PULSE = rings out on the kick, in on the snare. BOUNCE = drops that leap out of a ring of liquid, each at its own pace and for its own notes. SHANSHUI = mountains in ink on paper: a near one rises on every kick, steep pillars on the snare, and the notes are the summits on the skyline.',
              get: () => currentTrajectory, set: v => changeScene(() => { currentTrajectory = v; }, 'LEFT') },
            { type: 'toggle', label: 'Surround',
              tip: 'Lays the picture out the way the sound is: the main picture in the middle, full size, and a smaller one at each side of it, mirror images of each other (on an upright screen: at the top and the bottom). The middle of the mix stays in the middle; what is more on the left or the right is drawn at that side; what is wide is drawn at both. When the whole sound moves to one side the main picture moves with it, and with nothing in the middle (a player on each side) the two sides share the screen. Surround spread plays the middle on the sides too, so a mono source fills the stage. Each source can be placed by hand with its Pan, in Sources.',
              get: () => AUDIO.SURROUND, set: v => setSurround(v) },
            { type: 'range', label: 'Surround contrast', min: 0, max: 1, step: 0.01,
              tip: 'How small a level difference between left and right already puts a sound on one side. LOW = only what is mixed hard left or right leaves the middle. HIGH = a slight lean is enough. Only matters with Surround on.',
              get: () => AUDIO.SURROUND_CONTRAST, set: v => { AUDIO.SURROUND_CONTRAST = +v; if (window.__audio) window.__audio.refreshPans(); } },
            { type: 'range', label: 'Surround spread', min: 0, max: 1, step: 0.01,
              tip: 'How much of what sits in the middle is played at the sides too: the kick and sustained sound at both sides, quieter; hats, notes and snares at one side and then the other. The main picture stays as it is. 0 = the sides show only what the recording itself puts left or right. Only matters with Surround on.',
              get: () => AUDIO.SURROUND_SPREAD, set: v => AUDIO.SURROUND_SPREAD = +v },
            { type: 'range', label: 'Band threshold', min: 0,    max: 0.3,  step: 0.005,
              tip: 'Frequency bands quieter than this are ignored. Raise to filter background noise (room hum, faint mic pickup).',
              get: () => AUDIO.BAND_THRESHOLD, set: v => AUDIO.BAND_THRESHOLD = +v },
            { type: 'range', label: 'Splat force',    min: 0,    max: 6000, step: 50,
              tip: 'How hard each frame pushes the fluid. Higher = more violent motion. The main "intensity" knob.',
              get: () => AUDIO.SPLAT_FORCE, set: v => AUDIO.SPLAT_FORCE = +v },
            { type: 'range', label: 'Volume gain',    min: 0,    max: 4,    step: 0.05,
              tip: 'How much overall volume amplifies the force. 0 = volume ignored, only per-band energy matters.',
              get: () => AUDIO.VOLUME_GAIN, set: v => AUDIO.VOLUME_GAIN = +v },
            { type: 'range', label: 'Color gain',     min: 0,    max: 2,    step: 0.01,
              tip: 'Upper limit of per-splat color brightness. The screen can never get brighter than this per splat — bumper against whiteout.',
              get: () => AUDIO.COLOR_GAIN, set: v => AUDIO.COLOR_GAIN = +v },
            { type: 'range', label: 'Color knee',     min: 0.2,  max: 5,    step: 0.05,
              tip: 'Soft-clip steepness for per-splat brightness. Higher = approaches Color gain faster (more linear), lower = gentler ramp.',
              get: () => AUDIO.COLOR_KNEE, set: v => AUDIO.COLOR_KNEE = +v },
            { type: 'range', label: 'Volume compress', min: 0,   max: 3,    step: 0.05,
              tip: 'Loud passages dim each splat (force unchanged). Anti-whiteout. 0 = no compression, 2+ = aggressive ducking on loud sections.',
              get: () => AUDIO.VOLUME_COMPRESS, set: v => AUDIO.VOLUME_COMPRESS = +v },
            { type: 'range', label: 'Energy curve',   min: 0.5,  max: 3,    step: 0.05,
              tip: 'Exponent applied to band energy. >1 = punchier (quiet quieter, loud louder). <1 = compressed dynamics.',
              get: () => AUDIO.ENERGY_CURVE, set: v => AUDIO.ENERGY_CURVE = +v },
            { type: 'range', label: 'Anchor wobble',  min: 0,    max: 0.2,  step: 0.005,
              tip: 'For RANDOM trajectory only — how much each band\'s splat point drifts over time. 0 = pinned points, 0.2 = roaming.',
              get: () => AUDIO.ANCHOR_WOBBLE, set: v => AUDIO.ANCHOR_WOBBLE = +v },
        ],
    },
    {
        title: 'Onset / Beat',
        items: [
            { type: 'range',  label: 'Sensitivity',    min: 1,  max: 4,   step: 0.05,
              tip: 'Spectral flux must exceed its rolling average × this to fire an onset. Lower = catches every flicker, higher = only real beats.',
              get: () => AUDIO.ONSET_SENSITIVITY, set: v => AUDIO.ONSET_SENSITIVITY = +v },
            { type: 'range',  label: 'Cooldown (ms)',  min: 20, max: 500, step: 5,
              tip: 'Minimum gap between consecutive onsets. Raise to prevent machine-gun bursts on busy music. The nine modes follow each drum on its own and use a fraction of this gap.',
              get: () => AUDIO.ONSET_COOLDOWN_MS, set: v => AUDIO.ONSET_COOLDOWN_MS = +v },
            { type: 'range',  label: 'Burst base',     min: 0,  max: 20,  step: 1,
              tip: 'Baseline number of splats per onset, regardless of volume. In the nine modes: how big every hit is drawn.',
              get: () => AUDIO.ONSET_BURST_BASE, set: v => AUDIO.ONSET_BURST_BASE = +v },
            { type: 'range',  label: 'Burst gain',     min: 0,  max: 30,  step: 0.5,
              tip: 'Extra splats per onset added by volume. Big rooms get fat bursts; quiet onsets stay light. In the nine modes: how much louder passages enlarge the hits.',
              get: () => AUDIO.ONSET_BURST_GAIN, set: v => AUDIO.ONSET_BURST_GAIN = +v },
        ],
    },
    {
        title: 'Playback',
        items: [
            // Temporarily hidden — only default mic is in play.
            // { type: 'button', label: 'Change audio source',
            //   tip: 'Reopen the source picker (Microphone / Browser tab / Audio file).',
            //   action: () => { if (window.__showSourceOverlay) window.__showSourceOverlay(); } },
            // { type: 'button', label: 'Switch input device',
            //   tip: 'Jump straight to the audio input device list — useful for swapping between mic and virtual cables (VB-Cable / BlackHole).',
            //   action: () => { if (window.__showDevicePicker) window.__showDevicePicker(); } },
            { type: 'toggle', label: 'Paused',
              tip: 'Freeze the simulation. Splats keep being injected but motion stops. Shortcut: P key.',
              get: () => config.PAUSED, set: v => config.PAUSED = v },
            { type: 'button', label: 'Random splats',
              tip: 'Manually fire a multi-splat burst. Useful when testing visuals without audio. Shortcut: Space.',
              action: () => splatStack.push(Math.floor(Math.random() * 20) + 5) },
            { type: 'button', label: 'Reset preset',
              tip: 'Restore all Simulation + Effects values to the current mode preset. Audio knobs are not touched.',
              action: () => applyPreset(currentPresetName) },
            { type: 'button', label: 'Save as default',
              tip: 'Persist every current panel value (fluid + audio + trajectory + filter + glass) to this browser. Next page load will start from this snapshot instead of the factory DEFAULT.',
              action: (btn) => {
                  if (saveSettingsToStorage()) {
                      const orig = btn.textContent;
                      btn.textContent = t('Saved ✓');
                      setTimeout(() => { btn.textContent = orig; }, 1200);
                  }
              } },
            { type: 'button', label: 'Reset to factory',
              tip: 'Clear the saved snapshot from this browser and reload. Page will come back up with the factory defaults.',
              action: () => resetSettingsToFactory() },
            { type: 'button', label: 'Copy settings as JSON',
              tip: 'Copy the current panel state to your clipboard as a JSON object. Use this to share a configuration or paste into source code as a new factory default.',
              action: (btn) => {
                  copySettingsAsJSON().then(ok => {
                      const orig = btn.textContent;
                      btn.textContent = ok ? t('Copied ✓') : t('See console');
                      setTimeout(() => { btn.textContent = orig; }, 1400);
                  });
              } },
            { type: 'button', label: 'Export to file',
              tip: 'Download the current panel state as swirl-settings.json. Unlike "Save as default" (this browser only), the file works across devices, browsers and after clearing site data — re-load it any time with "Import settings".',
              action: (btn) => {
                  const ok = exportSettingsToFile();
                  const orig = btn.textContent;
                  btn.textContent = ok ? t('Exported ✓') : t('See console');
                  setTimeout(() => { btn.textContent = orig; }, 1400);
              } },
            { type: 'button', label: 'Import settings',
              tip: 'Load a swirl-settings.json file exported earlier (or shared by someone else) and apply every value immediately. Tip: follow with "Save as default" to keep it on the next page load.',
              action: (btn) => {
                  const input = document.getElementById('settings-import-input');
                  if (!input) return;
                  // Re-bind each click so the closure always sees this btn.
                  input.onchange = () => {
                      const file = input.files && input.files[0];
                      input.value = '';   // allow re-picking the same file later
                      if (!file) return;
                      importSettingsFromFile(file).then(ok => {
                          const orig = btn.textContent;
                          btn.textContent = ok ? t('Imported ✓') : t('Bad file');
                          setTimeout(() => { btn.textContent = orig; }, 1600);
                      });
                  };
                  input.click();
              } },
        ],
    },
];

const __ctrlRefreshers = [];

// ---- Tooltip ----
// One floating element, anchored to the right of the panel,
// vertically tracking whichever control the pointer is over.
let __tipEl = null;
let __tipHideTimer = null;
const PANEL_WIDTH = 300;     // keep in sync with .panel { width: 300px }
const TIP_GAP     = 14;       // px between panel edge and tooltip

function ensureTooltipEl () {
    if (__tipEl) return __tipEl;
    __tipEl = document.createElement('div');
    __tipEl.className = 'tooltip';
    document.body.appendChild(__tipEl);
    return __tipEl;
}

function bindTooltip (el, text) {
    if (!text) return;
    el.classList.add('has-tip');
    el.addEventListener('mouseenter', () => {
        clearTimeout(__tipHideTimer);
        const tip = ensureTooltipEl();
        tip.textContent = t(text);
        tip.classList.add('visible');
        const r = el.getBoundingClientRect();
        // Position to the right of the panel, vertically aligned with control center
        tip.style.left = (PANEL_WIDTH + TIP_GAP) + 'px';
        // After content is set, measure height so we can clamp into viewport
        const h = tip.offsetHeight;
        const wantedY = r.top + r.height / 2 - h / 2;
        const clampedY = Math.max(12, Math.min(window.innerHeight - h - 12, wantedY));
        tip.style.top = clampedY + 'px';
    });
    el.addEventListener('mouseleave', () => {
        // tiny delay so moving across the tip's edge doesn't flicker
        __tipHideTimer = setTimeout(() => {
            if (__tipEl) __tipEl.classList.remove('visible');
        }, 60);
    });
}

function buildSettingsPanel () {
    const panel = document.getElementById('panel');
    if (!panel) return;
    // Only remove schema-built sections; leave the close button and the
    // dynamically-managed mixer section alone.
    panel.querySelectorAll('section:not(#mixer-section)').forEach(s => s.remove());
    PANEL_SCHEMA.forEach(section => {
        const sec = document.createElement('section');
        const h = document.createElement('h3');
        h.textContent = t(section.title);
        sec.appendChild(h);
        section.items.forEach(item => sec.appendChild(buildControl(item)));
        panel.appendChild(sec);
    });
}

function buildControl (item) {
    const wrap = document.createElement('div');
    wrap.className = 'ctrl';
    // Bind tooltip on the wrapper so hovering anywhere on the row triggers it
    if (item.tip) bindTooltip(wrap, item.tip);

    if (item.type === 'range') {
        const row = document.createElement('div');
        row.className = 'ctrl-row';
        const lbl = document.createElement('span');
        lbl.textContent = t(item.label);
        const val = document.createElement('span');
        val.className = 'ctrl-value';
        row.appendChild(lbl); row.appendChild(val);

        const input = document.createElement('input');
        input.type = 'range';
        input.min = item.min; input.max = item.max; input.step = item.step;
        const fmt = v => {
            const n = +v;
            return Number.isInteger(item.step) ? n.toFixed(0) :
                   item.step >= 0.1 ? n.toFixed(1) :
                   item.step >= 0.01 ? n.toFixed(2) :
                                       n.toFixed(3);
        };
        const sync = () => { input.value = item.get(); val.textContent = fmt(input.value); };
        input.addEventListener('input', () => { item.set(+input.value); val.textContent = fmt(input.value); });
        sync();
        __ctrlRefreshers.push(sync);

        wrap.appendChild(row);
        wrap.appendChild(input);
        return wrap;
    }

    if (item.type === 'select') {
        const row = document.createElement('div');
        row.className = 'ctrl-row';
        const lbl = document.createElement('span');
        lbl.textContent = t(item.label);
        const sel = document.createElement('select');
        item.options.forEach(o => {
            const opt = document.createElement('option');
            opt.value = o; opt.textContent = t(o);
            sel.appendChild(opt);
        });
        const sync = () => { sel.value = String(item.get()); };
        sel.addEventListener('change', () => item.set(sel.value));
        sync();
        __ctrlRefreshers.push(sync);
        row.appendChild(lbl); row.appendChild(sel);
        wrap.appendChild(row);
        return wrap;
    }

    if (item.type === 'toggle') {
        const lab = document.createElement('label');
        lab.className = 'ctrl-toggle';
        const txt = document.createElement('span');
        txt.textContent = t(item.label);
        const inp = document.createElement('input');
        inp.type = 'checkbox';
        const dot = document.createElement('span');
        dot.className = 'dot';
        const sync = () => { inp.checked = !!item.get(); };
        inp.addEventListener('change', () => item.set(inp.checked));
        sync();
        __ctrlRefreshers.push(sync);
        lab.appendChild(txt); lab.appendChild(inp); lab.appendChild(dot);
        wrap.appendChild(lab);
        return wrap;
    }

    if (item.type === 'color') {
        const row = document.createElement('div');
        row.className = 'ctrl-row';
        const lbl = document.createElement('span');
        lbl.textContent = t(item.label);
        const inp = document.createElement('input');
        inp.type = 'color';
        const sync = () => { inp.value = item.get(); };
        inp.addEventListener('input', () => item.set(inp.value));
        sync();
        __ctrlRefreshers.push(sync);
        row.appendChild(lbl); row.appendChild(inp);
        wrap.appendChild(row);
        return wrap;
    }

    if (item.type === 'button') {
        const btn = document.createElement('button');
        btn.className = 'ctrl-button';
        btn.textContent = t(item.label);
        btn.addEventListener('click', () => item.action(btn));
        wrap.appendChild(btn);
        return wrap;
    }

    return wrap;
}

function refreshPanel () {
    __ctrlRefreshers.forEach(fn => fn());
}

// Patch applyPreset so the panel reflects preset changes
const __origApplyPreset = applyPreset;
applyPreset = function (name) {
    __origApplyPreset(name);
    refreshPanel();
};

// ============================================================
// SETTINGS PERSISTENCE
// `Save as default` writes the current panel state (every knob —
// fluid config, audio mapping, trajectory, preset, filter, glass
// params) to localStorage. On the next page load the snapshot is
// hydrated AFTER the factory DEFAULT preset, so it overrides it.
// ============================================================

const SWIRL_STORAGE_KEY = 'swirl-settings-v1';

function captureSettings () {
    return {
        version: 2,
        config: { ...config },
        AUDIO: { ...AUDIO },
        PALETTE: { ...PALETTE },
        currentTrajectory,
        currentPresetName,
        filterState: { ...filterState },
    };
}

function saveSettingsToStorage () {
    try {
        localStorage.setItem(SWIRL_STORAGE_KEY, JSON.stringify(captureSettings()));
        return true;
    } catch (e) {
        console.warn('Save failed:', e);
        return false;
    }
}

// Apply a settings snapshot (from localStorage OR an imported file) onto the
// live state. Pure data — it does NOT touch the DOM/shaders, so callers must
// follow it with syncUIFromState() when applying after first paint.
function applySettings (s) {
    if (!s || typeof s !== 'object') return false;
    if (s.config)        Object.assign(config, s.config);
    if (s.AUDIO)         Object.assign(AUDIO, s.AUDIO);
    if (s.PALETTE)       Object.assign(PALETTE, s.PALETTE);
    if (s.filterState)   Object.assign(filterState, s.filterState);
    if (typeof s.currentTrajectory === 'string')  currentTrajectory  = s.currentTrajectory === 'RAIN' ? 'BLINK' : s.currentTrajectory;
    if (typeof s.currentPresetName === 'string') {
        // Migrate renamed/removed preset names from old snapshots:
        // RAIN became BLINK; DEFAULT was merged into RAINBOW.
        let n = s.currentPresetName;
        if (n === 'RAIN') n = 'BLINK';
        if (n === 'DEFAULT') n = 'RAINBOW';
        // version 1: the page opened with what is FLOW now, under the name of SMOKE; and the modes had no
        // brightness of their own (see PRESETS)
        if (n === 'SMOKE' && s.currentTrajectory === 'ANCHORS' && !(s.version > 1)) n = 'FLOW';
        currentPresetName = PRESETS[n] ? n : 'RAINBOW';
        if (!s.config || s.config.BRIGHTNESS == null) {
            config.BRIGHTNESS = PRESETS[currentPresetName].BRIGHTNESS;
            config.HIGHLIGHTS = PRESETS[currentPresetName].HIGHLIGHTS;
        }
    }
    return true;
}

// Push the whole in-memory state out to the UI + shaders at once. Used after a
// bulk change (import) so sliders, toggles, mode tabs, filter tabs and the
// WebGL keywords all catch up together.
function syncUIFromState () {
    updateKeywords();
    document.querySelectorAll('.modes button').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === currentPresetName);
    });
    applyFilter();   // also re-syncs the .filters tab bar active state
    applyMaterial(); // same for the .materials tab bar
    applyComposition();
    setSurround(AUDIO.SURROUND);     // the switch beside autoplay
    refreshPanel();  // re-syncs every panel slider / toggle / select
}

function loadSettingsFromStorage () {
    try {
        const raw = localStorage.getItem(SWIRL_STORAGE_KEY);
        if (!raw) return false;
        return applySettings(JSON.parse(raw));
    } catch (e) {
        console.warn('Load failed:', e);
        return false;
    }
}

function resetSettingsToFactory () {
    try { localStorage.removeItem(SWIRL_STORAGE_KEY); } catch (e) {}
    location.reload();
}

async function copySettingsAsJSON () {
    const json = JSON.stringify(captureSettings(), null, 2);
    try {
        await navigator.clipboard.writeText(json);
        return true;
    } catch (e) {
        console.warn('Clipboard write failed, dumping to console instead:', e);
        console.log(json);
        return false;
    }
}

// Download the current settings as a .json file. Pairs with importSettings():
// unlike "Save as default" (localStorage), a file survives across devices,
// browsers and cache clears.
function exportSettingsToFile () {
    try {
        const json = JSON.stringify(captureSettings(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        downloadURI('swirl-settings.json', url);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return true;
    } catch (e) {
        console.warn('Export failed:', e);
        return false;
    }
}

// Read a user-picked .json file, sanity-check it's a SWIRL snapshot, apply it
// and refresh the UI. Resolves true on success, false on a bad/unknown file.
function importSettingsFromFile (file) {
    return new Promise(resolve => {
        if (!file) return resolve(false);
        const reader = new FileReader();
        reader.onload = () => {
            let s;
            try { s = JSON.parse(reader.result); }
            catch (e) { console.warn('Import: not valid JSON', e); return resolve(false); }
            // Shape guard so an unrelated .json doesn't silently wipe state.
            if (!s || typeof s !== 'object' ||
                (!s.config && !s.AUDIO && !s.PALETTE && !s.filterState)) {
                console.warn('Import: not a SWIRL settings file', s);
                return resolve(false);
            }
            applySettings(s);
            syncUIFromState();
            resolve(true);
        };
        reader.onerror = () => { console.warn('Import: read error', reader.error); resolve(false); };
        reader.readAsText(file);
    });
}

// ============================================================
// UI BOOTSTRAP
// Mic enable button, mode switching, debug overlay rendering.
// ============================================================

window.addEventListener('DOMContentLoaded', () => {
    buildSettingsPanel();

    // Hydrate any user-saved snapshot on top of the factory baseline
    // (which now lives in the top-of-file `config`/`AUDIO`/`filterState`
    // literals + `currentPresetName = 'FLOW'`, whose preset has the same
    // numbers). We deliberately do NOT call applyPreset() here — it would
    // undo what was saved.
    loadSettingsFromStorage();

    // Sync DOM / shaders to whatever the resolved state is
    updateKeywords();
    document.querySelectorAll('.modes button').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === currentPresetName);
    });
    refreshPanel();

    const panel = document.getElementById('panel');
    const panelToggle = document.getElementById('panel-toggle');
    const panelClose = document.getElementById('panel-close');
    panelToggle.addEventListener('click', () => {
        panel.classList.toggle('open');
        panelToggle.classList.toggle('open');
        refreshPanel(); // catch up if keyboard / preset changed things
    });
    panelClose.addEventListener('click', () => {
        panel.classList.remove('open');
        panelToggle.classList.remove('open');
    });

    // Language toggle: EN / 中. setLanguage() re-renders panel + statics.
    document.querySelectorAll('.lang-opt').forEach(btn => {
        btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
    });
    // Apply currently-loaded language now that all DOM + panel exist
    applyLanguage();

    // Presentation mode: body.presenting hides all chrome (title, tabs,
    // panel, footer, mic-status) via CSS; only the toggle itself stays.
    const presentToggle = document.getElementById('present-toggle');
    presentToggle.addEventListener('click', () => {
        const on = document.body.classList.toggle('presenting');
        presentToggle.classList.toggle('active', on);
        if (on) {
            // Auto-close the settings panel so it can't pop back in over the canvas
            panel.classList.remove('open');
            panelToggle.classList.remove('open');
        }
        // In the desktop app, presenting is full screen too
        if (APP && on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
        if (APP && !on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    });
    // ... and leaving full screen (Esc) stops presenting
    if (APP) document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement && document.body.classList.contains('presenting')) presentToggle.click();
    });

    const overlay = document.getElementById('overlay');
    const overlayHint = document.getElementById('overlay-hint');
    const fileInput = document.getElementById('file-input');
    const micDot = document.getElementById('mic-dot');
    const micLabel = document.getElementById('mic-label');
    const srcBtns = document.querySelectorAll('.src-btn');
    const sourceButtonsEl = document.querySelector('.source-buttons');
    const devicePicker = document.getElementById('device-picker');
    const deviceList = document.getElementById('device-list');
    const deviceBackBtn = document.getElementById('device-back');

    // Disable unsupported source buttons up-front. Safari HAS getDisplayMedia
    // but never delivers audio tracks from it (WebKit doesn't implement
    // display-capture audio), so the button would always dead-end there.
    const displayBtn = document.querySelector('.src-btn[data-source="display"]');
    if (APP) {
        // the desktop app: there are no tabs, only the computer's own sound
        const nameEl = displayBtn.querySelector('.src-name'), hintEl = displayBtn.querySelector('.src-hint');
        nameEl.dataset.i18n = 'System audio';
        hintEl.dataset.i18n = APP.systemAudio ? 'Everything this computer is playing'
            : APP.platform === 'darwin' ? 'On a Mac: play it into BlackHole, then pick BlackHole under Audio interface'
            : 'Pick the monitor of your speakers under Audio interface';
        nameEl.textContent = t(nameEl.dataset.i18n); hintEl.textContent = t(hintEl.dataset.i18n);
    }
    if (!canCaptureDisplay()) {
        displayBtn.disabled = true;
        // permaDisabled keeps showOverlay()'s blanket re-enable from
        // resurrecting the button after an unrelated error.
        displayBtn.dataset.permaDisabled = '1';
        // Tag with i18n key so applyLanguage() can re-render on toggle
        const hintEl = displayBtn.querySelector('.src-hint');
        const key = APP ? hintEl.dataset.i18n
            : isPhoneOrTablet() ? 'Not on phones and tablets — this needs a computer'
            : isSafari() ? 'Safari can’t capture tab / system audio — use Chrome or Edge, or add an audio file.'
            : 'Not supported in this browser — try Chrome or Edge';
        hintEl.dataset.i18n = key;
        hintEl.textContent = t(key);
    }

    const midiBtn = document.querySelector('.src-btn[data-source="midi"]');
    if (midiBtn && !navigator.requestMIDIAccess) {
        midiBtn.disabled = true;
        midiBtn.dataset.permaDisabled = '1';
        const hintEl = midiBtn.querySelector('.src-hint');
        hintEl.dataset.i18n = 'No MIDI in this browser — use Chrome or Edge on a computer';
        hintEl.textContent = t(hintEl.dataset.i18n);
    }

    function setHint (msg, isError) {
        overlayHint.textContent = msg || '';
        overlayHint.classList.toggle('error', !!isError);
    }

    const pickerTitle = devicePicker.querySelector('.device-picker-title');
    const pickerFoot = devicePicker.querySelector('.device-picker-foot');

    function showSourceButtons () {
        sourceButtonsEl.hidden = false;
        devicePicker.hidden = true;
    }

    // the picker lists audio inputs (an interface, opened with all its inputs) or MIDI inputs
    function setPickerKind (kind) {
        const key = kind === 'midi' ? 'Choose MIDI input' : 'Choose audio input';
        pickerTitle.dataset.i18n = key;
        pickerTitle.textContent = t(key);
        pickerFoot.hidden = kind === 'midi';
    }

    async function showMidiPickerView () {
        sourceButtonsEl.hidden = true;
        devicePicker.hidden = false;
        setPickerKind('midi');
        deviceList.innerHTML = '<div class="device-item" style="cursor:default; opacity:0.5">' + t('Loading devices…') + '</div>';
        setHint('');
        try {
            const inputs = await getAnalyzer().listMidiInputs();
            deviceList.innerHTML = '';
            if (inputs.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'device-item';
                empty.style.cursor = 'default';
                empty.style.opacity = '0.5';
                empty.textContent = t('No MIDI inputs found.');
                deviceList.appendChild(empty);
                return;
            }
            const items = inputs.length > 1 ? [...inputs, { id: 'ALL', name: t('All MIDI inputs') }] : inputs;
            for (const d of items) {
                const btn = document.createElement('button');
                btn.className = 'device-item';
                btn.textContent = d.manufacturer && !d.name.includes(d.manufacturer) ? `${d.name} · ${d.manufacturer}` : d.name;
                btn.addEventListener('click', () => pickSource('midi', null, d.id));
                deviceList.appendChild(btn);
            }
        } catch (err) {
            console.error('MIDI error:', err);
            deviceList.innerHTML = '';
            setHint(midiErrorText(err), true);
        }
    }

    function midiErrorText (err) {
        const msg = err && err.message, name = err && err.name;
        if (msg === 'NO_MIDI') return t('This browser has no MIDI. Use Chrome or Edge on a computer — Safari doesn’t support it.');
        if (msg === 'NO_MIDI_INPUT') return t('No MIDI instrument found. Connect it by USB (or through a MIDI interface), switch it on and try again.');
        if (msg === 'INSECURE_CONTEXT') return t('Microphone needs HTTPS or localhost. This page is on neither, so the browser blocks it. Open the HTTPS link or run a local server.');
        if (name === 'NotAllowedError' || name === 'SecurityError') return t('MIDI access was blocked. Click the 🔒 icon in the address bar, allow MIDI devices, then try again.');
        return t('Failed to start source. See console for details.');
    }

    function showOverlay () {
        overlay.classList.remove('hidden');
        showSourceButtons();
        srcBtns.forEach(b => { if (!b.dataset.permaDisabled) b.disabled = false; });
        setHint('');
    }

    async function showDevicePickerView () {
        sourceButtonsEl.hidden = true;
        devicePicker.hidden = false;
        setPickerKind('audio');
        deviceList.innerHTML = '<div class="device-item" style="cursor:default; opacity:0.5">' + t('Loading devices…') + '</div>';
        setHint('');
        const audio = getAnalyzer();
        try {
            const devices = await audio.listInputDevices();
            renderDeviceList(devices, audio.currentDeviceId);
        } catch (err) {
            console.error('Enumerate error:', err);
            deviceList.innerHTML = '';
            if (err && err.name === 'NotAllowedError') {
                setHint(t('Microphone permission denied — needed to list devices.'), true);
            } else {
                setHint(t('Could not list audio devices.'), true);
            }
        }
    }

    function renderDeviceList (devices, activeId) {
        deviceList.innerHTML = '';
        if (devices.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'device-item';
            empty.style.cursor = 'default';
            empty.style.opacity = '0.5';
            empty.textContent = t('No audio inputs found.');
            deviceList.appendChild(empty);
            return;
        }
        devices.forEach(d => {
            const btn = document.createElement('button');
            btn.className = 'device-item';
            if (d.deviceId === activeId) btn.classList.add('active');
            btn.textContent = d.label;
            btn.addEventListener('click', () => pickSource('interface', null, d.deviceId));
            deviceList.appendChild(btn);
        });
    }

    function reflectActiveSource () {
        const audio = window.__audio;
        const n = audio ? audio.sources.length : 0;
        if (n > 0) {
            micDot.classList.add('active');
            micLabel.removeAttribute('data-off');
            const first = audio.sources[0].label;
            micLabel.textContent = n > 1 ? `${first} +${n - 1}` : first;
        } else {
            micDot.classList.remove('active');
            // data-off marker lets applyLanguage() re-translate this on toggle
            micLabel.setAttribute('data-off', '');
            micLabel.textContent = t('OFF');
        }
    }

    // Build / refresh the SOURCES mixer pinned at the top of the settings panel.
    // Sources come and go at runtime, so this rebuilds its rows on each change.
    function renderMixer () {
        const panel = document.getElementById('panel');
        if (!panel) return;
        let sec = document.getElementById('mixer-section');
        if (!sec) {
            sec = document.createElement('section');
            sec.id = 'mixer-section';
            const closeBtn = panel.querySelector('.panel-close');
            panel.insertBefore(sec, closeBtn ? closeBtn.nextSibling : panel.firstChild);
        }
        const audio = window.__audio;
        const sources = audio ? audio.sources : [];
        sec.innerHTML = '';

        const h = document.createElement('h3');
        h.textContent = t('Sources');
        sec.appendChild(h);

        // Add-source buttons
        const add = document.createElement('div');
        add.className = 'mixer-add';
        const mkAdd = (label, kind, disabled) => {
            const b = document.createElement('button');
            b.className = 'mixer-add-btn';
            b.textContent = label;
            if (disabled) b.disabled = true;
            b.addEventListener('click', () => {
                if (kind === 'file') fileInput.click();
                else if (kind === 'interface') window.__showDevicePicker();
                else if (kind === 'midi') window.__showMidiPicker();
                else pickSource(kind);
            });
            return b;
        };
        const noDisplay = !canCaptureDisplay();
        add.appendChild(mkAdd(t('+ Mic'), 'mic', false));
        add.appendChild(mkAdd(t('+ System'), 'display', noDisplay));
        add.appendChild(mkAdd(t('+ File'), 'file', false));
        sec.appendChild(add);
        // instruments: one input of an audio interface (a drum mic, a guitar…), a MIDI instrument
        const add2 = document.createElement('div');
        add2.className = 'mixer-add';
        add2.appendChild(mkAdd(t('+ Interface'), 'interface', false));
        add2.appendChild(mkAdd(t('+ MIDI'), 'midi', !navigator.requestMIDIAccess));
        sec.appendChild(add2);

        if (sources.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'mixer-empty';
            empty.textContent = t('No sources yet.');
            sec.appendChild(empty);
            return;
        }

        sources.forEach(s => {
            const row = document.createElement('div');
            row.className = 'mixer-row';

            const top = document.createElement('div');
            top.className = 'mixer-row-top';
            const name = document.createElement('span');
            name.className = 'mixer-name';
            name.textContent = s.label;
            const pct = document.createElement('span');
            pct.className = 'mixer-pct';
            pct.textContent = Math.round(s.level * 100) + '%';
            top.appendChild(name);
            top.appendChild(pct);
            row.appendChild(top);

            const ctrl = document.createElement('div');
            ctrl.className = 'mixer-ctrl';

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'mixer-fader';
            slider.min = '0'; slider.max = '2'; slider.step = '0.01';
            slider.value = String(s.level);
            slider.addEventListener('input', () => {
                audio.setSourceLevel(s.id, +slider.value);
                pct.textContent = Math.round(+slider.value * 100) + '%';
            });

            const mute = document.createElement('button');
            mute.className = 'mixer-mute';
            mute.textContent = 'M';
            mute.title = t('Mute');
            mute.classList.toggle('muted', s.muted);
            mute.addEventListener('click', () => {
                audio.setSourceMuted(s.id, !s.muted);
                mute.classList.toggle('muted', s.muted);
            });

            const rm = document.createElement('button');
            rm.className = 'mixer-remove';
            rm.textContent = '✕';
            rm.title = t('Remove');
            rm.addEventListener('click', () => audio.removeSource(s.id));

            ctrl.appendChild(slider);
            ctrl.appendChild(mute);
            ctrl.appendChild(rm);
            row.appendChild(ctrl);

            // Surround: where the source sits between left and right
            if (AUDIO.SURROUND) {
                const panRow = document.createElement('label');
                panRow.className = 'mixer-pan';
                const cap = document.createElement('span');
                cap.textContent = t('Pan');
                const pan = document.createElement('input');
                pan.type = 'range';
                pan.className = 'mixer-fader';
                pan.min = '-1'; pan.max = '1'; pan.step = '0.05';
                pan.value = String(s.pan || 0);
                const where = document.createElement('span');
                where.className = 'mixer-pct';
                const say = v => { where.textContent = Math.abs(v) < 0.05 ? t('C') : (v < 0 ? t('L') : t('R')) + ' ' + Math.round(Math.abs(v) * 100); };
                say(s.pan || 0);
                pan.addEventListener('input', () => { audio.setSourcePan(s.id, +pan.value); say(s.pan); });
                pan.addEventListener('change', () => { pan.value = String(s.pan); });       // settles on the middle when let go near it
                panRow.appendChild(cap);
                panRow.appendChild(pan);
                panRow.appendChild(where);
                row.appendChild(panRow);
            }

            // which input of the device it listens to, how a MIDI instrument is read, what it plays in Mix
            const opts = document.createElement('div');
            opts.className = 'mixer-opts';
            const mkSel = (caption, options, value, onChange) => {
                const wrap = document.createElement('label');
                wrap.className = 'mixer-opt';
                const cap = document.createElement('span');
                cap.textContent = t(caption);
                const sel = document.createElement('select');
                for (const [v, text] of options) {
                    const o = document.createElement('option');
                    o.value = v; o.textContent = text;
                    sel.appendChild(o);
                }
                sel.value = value;
                sel.addEventListener('change', () => onChange(sel.value));
                wrap.appendChild(cap);
                wrap.appendChild(sel);
                opts.appendChild(wrap);
            };
            if (s.channels > 1) {
                // all of the device, one input, or (more than two inputs) a stereo pair: 1+2, 3+4…
                const inputs = [['0', s.channels === 2 ? t('All (stereo)') : t('All')]];
                for (let i = 1; i <= s.channels; i++) inputs.push([String(i), String(i)]);
                if (s.channels > 2) for (let k = 1; k * 2 <= s.channels; k++) inputs.push(['p' + k, `${k * 2 - 1}+${k * 2}`]);
                mkSel('Input', inputs, String(s.channel), v => { audio.setSourceChannel(s.id, v[0] === 'p' ? v : +v); renderMixer(); });
            }
            if (s.kind === 'midi') {
                mkSel('Read as', [['auto', t('Auto')], ['drums', t('Drums')], ['keys', t('Keys')]], s.rhythm.mode, v => audio.setSourceMapping(s.id, v));
            }
            mkSel('In Mix', [['AUTO', t('Auto')], ...SHOW_RIGS.map(m => [m, t(MODE_LABELS[m])])], s.effect || 'AUTO', v => {
                audio.setSourceEffect(s.id, v);
                // the choice shows at once: Mix comes on, taken back from autoplay
                if (v !== 'AUTO' && currentTrajectory !== 'MIX') { setAutoplay(false); applyPreset('MIX'); refreshPanel(); }
            });
            row.appendChild(opts);
            sec.appendChild(row);
        });
        const note = document.createElement('div');
        note.className = 'mixer-note';
        note.textContent = t('In Mix, each source can play an effect of its own.') + (AUDIO.SURROUND ? ' ' + t('With Surround on, Pan puts a source on the left or the right of the screen.') : '');
        sec.appendChild(note);
    }
    // the modes' names, as their tabs show them
    const MODE_LABELS = { SMOKE: 'Smoke', INK: 'Ink', RAINBOW: 'Rainbow', AQUA: 'Aqua', BLINK: 'Blink', VORTEX: 'Vortex', KALEIDO: 'Kaleido', COMET: 'Comet', PULSE: 'Pulse', BOUNCE: 'Bounce' };
    window.__renderMixer = renderMixer;

    // Lazy singleton — created on first source selection, reused across switches
    function getAnalyzer () {
        if (!window.__audio) {
            window.__audio = new AudioAnalyzer();
            // Fires on every add / remove / auto-end — keep mixer + indicator in sync
            window.__audio.onSourcesChanged = () => {
                renderMixer();
                reflectActiveSource();
                if (window.__audio.sources.length === 0) {
                    showOverlay();   // re-enables source buttons AND clears the hint…
                    setHint(t('All sources removed. Add one to begin.'));  // …so set it after
                }
            };
        }
        return window.__audio;
    }

    // Set true once pickSource has surfaced a specific failure reason, so the
    // 3s safety-net timer below won't clobber it with a generic message.
    let micErrorShown = false;

    // fromGesture: false only for the page-load auto-start. Every button /
    // picker path is a real user activation, so a NotAllowedError there
    // means genuinely blocked — not "just needs a tap".
    async function pickSource (kind, file, deviceId, fromGesture = true) {
        micErrorShown = false;
        srcBtns.forEach(b => b.disabled = true);
        setHint(t('Requesting…'));
        const audio = getAnalyzer();
        try {
            if (kind === 'mic') {
                await audio.addMicrophone(deviceId);
            } else if (kind === 'interface') {
                const src = await audio.addMicrophone(deviceId, true);
                // several inputs: open Sources, where each instrument's input is picked
                const panel = document.getElementById('panel');
                if (src.channels > 1 && panel && !panel.classList.contains('open')) document.getElementById('panel-toggle').click();
            } else if (kind === 'midi') {
                await audio.addMidi(deviceId);
            } else if (kind === 'display') {
                await audio.addDisplay();
            } else if (kind === 'file') {
                await audio.addFile(file);
            }
            overlay.classList.add('hidden');
            renderMixer();
            reflectActiveSource();
            setHint('');
        } catch (err) {
            console.error('Source error:', err);
            // A precise reason is about to be shown — stop the 3s safety net
            // from clobbering it with the generic "didn't start" message.
            micErrorShown = true;
            const msg = err && err.message;
            const name = err && err.name;

            // Resolve a message that fits the KIND being added — pickSource is
            // shared across mic / system / file, so e.g. a cancelled screen
            // share must not show microphone-permission wording.
            let text;
            if (kind === 'midi') {
                text = midiErrorText(err);
            } else if (msg === 'INSECURE_CONTEXT') {
                text = t('Microphone needs HTTPS or localhost. This page is on neither, so the browser blocks it. Open the HTTPS link or run a local server.');
            } else if (msg === 'NO_MEDIA_DEVICES') {
                text = t('This browser blocks microphone access. If you opened the link inside an app (WeChat, etc.), tap ⋯ and "Open in browser" — use Chrome, Edge or Safari.');
            } else if (msg === 'UNSUPPORTED') {
                text = t('This browser does not support tab / system audio capture.');
            } else if (msg === 'NO_AUDIO_TRACK') {
                // macOS can only deliver audio from TAB shares; picking a
                // window (or screen, on other browsers) silently drops audio.
                text = isMacPlatform()
                    ? t('No audio in that share. On a Mac, choose a browser TAB (not a window or the screen) and tick "Also share tab audio".')
                    : t('No audio captured. Check "Share audio" when picking the source.');
            } else if (name === 'NotAllowedError' || name === 'SecurityError') {
                if (kind === 'display') {
                    text = t('Screen / tab share was cancelled or denied. Click + System again and remember to tick "Share audio".');
                } else if (kind === 'file') {
                    text = t('Couldn’t play that file. Tap + File and pick an audio file again.');
                } else {
                    // mic: truly blocked vs just needs a user gesture.
                    // Chrome & co expose the Permissions API; Safari rejects
                    // the 'microphone' query entirely, so there fall back on
                    // fromGesture — a denial DURING a real user tap can only
                    // mean the permission is actually blocked, and showing
                    // "tap to start" again would loop the user forever.
                    let permState = null;
                    try {
                        if (navigator.permissions && navigator.permissions.query) {
                            permState = (await navigator.permissions.query({ name: 'microphone' })).state;
                        }
                    } catch (_) { /* Safari etc. may reject the 'microphone' name */ }
                    const blocked = permState === 'denied' || (permState === null && fromGesture);
                    text = blocked
                        ? t('Microphone access is blocked for this site. Chrome/Edge: click the 🔒 icon in the address bar and allow Microphone. Safari: menu Safari → Settings → Websites → Microphone → Allow; also check macOS System Settings → Privacy & Security → Microphone. Then reload.')
                        : t('Tap the Microphone button below to start — the browser only turns the mic on after you tap.');
                }
            } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
                text = t('No microphone found. Connect one and click Microphone to retry.');
            } else if (name === 'NotReadableError' || name === 'TrackStartError') {
                text = t('The microphone is in use by another app. Close it and click Microphone to retry.');
            } else if (name === 'OverconstrainedError') {
                text = t('That device is no longer available. Pick another.');
            } else if (name === 'NotSupportedError') {
                text = kind === 'file'
                    ? t('That audio file format isn’t supported. Try MP3, WAV or OGG.')
                    : t('This browser can’t capture live mic / system audio (common in embedded preview browsers). Add an audio File instead, or open the page in Chrome / Edge / Safari.');
            } else {
                text = t('Failed to start source. See console for details.');
            }

            // Route it: if other sources are already running, keep them and show
            // the error inline in the mixer; only the zero-source case takes over
            // the full start overlay.
            if (audio.sources.length > 0) {
                renderMixer();
                const sec = document.getElementById('mixer-section');
                if (sec) {
                    const e = document.createElement('div');
                    e.className = 'mixer-error';
                    e.textContent = text;
                    const addRow = sec.querySelector('.mixer-add');
                    if (addRow && addRow.nextSibling) sec.insertBefore(e, addRow.nextSibling);
                    else sec.appendChild(e);
                }
            } else {
                overlay.classList.remove('hidden');
                srcBtns.forEach(b => { if (!b.dataset.permaDisabled) b.disabled = false; });
                setHint(text, true);
                if (name === 'OverconstrainedError') showDevicePickerView();
            }
        }
    }

    srcBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const kind = btn.dataset.source;
            if (kind === 'file') {
                fileInput.click();
            } else if (kind === 'mic') {
                // Temporarily skip device picker — go straight to default mic.
                // To re-enable: call `showDevicePickerView()` instead.
                pickSource('mic');
            } else if (kind === 'interface') {
                showDevicePickerView();
            } else if (kind === 'midi') {
                showMidiPickerView();
            } else {
                pickSource(kind);
            }
        });
    });
    deviceBackBtn.addEventListener('click', showSourceButtons);
    fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) {
            pickSource('file', fileInput.files[0]);
            fileInput.value = '';
        }
    });

    // Expose for the Panel buttons
    window.__showSourceOverlay = showOverlay;
    window.__showDevicePicker = () => {
        overlay.classList.remove('hidden');
        showDevicePickerView();
    };
    window.__showMidiPicker = () => {
        overlay.classList.remove('hidden');
        showMidiPickerView();
    };

    document.querySelectorAll('.modes button').forEach(btn => {
        btn.addEventListener('click', () => { setAutoplay(false); changeScene(() => applyPreset(btn.dataset.mode), btn); });
    });

    // Autoplay: the scene changes by itself, on the beat (see AUTOPLAY)
    document.getElementById('autoplay-toggle').addEventListener('click', () => setAutoplay(!AUTOPLAY.on));
    document.getElementById('surround-toggle').addEventListener('click', () => { setSurround(!AUDIO.SURROUND); refreshPanel(); });
    initScroll();
    setSurround(AUDIO.SURROUND);        // as saved

    // Filter tab bar — keeps tabs + panel select in sync via filterState
    document.querySelectorAll('.filters button').forEach(btn => {
        btn.addEventListener('click', () => {
            setAutoplay(false);
            changeScene(() => {
                const name = btn.dataset.filter;
                filterState.name = name;
                if (isGlassFilter(name)) loadGlassPreset(name);
                applyFilter();
                refreshPanel();
            }, btn);
        });
    });
    applyFilter();

    // Material tab bar — same contract as the filter tabs, state lives in config.MATERIAL
    document.querySelectorAll('.materials button').forEach(btn => {
        btn.addEventListener('click', () => {
            setAutoplay(false);
            changeScene(() => { config.MATERIAL = btn.dataset.material; applyMaterial(); refreshPanel(); }, btn);
        });
    });
    applyMaterial();

    // Composition tab bar — the same again, with config.COMPOSITION
    document.querySelectorAll('.compositions button').forEach(btn => {
        btn.addEventListener('click', () => {
            setAutoplay(false);
            changeScene(() => { config.COMPOSITION = btn.dataset.composition; applyComposition(); refreshPanel(); }, btn);
        });
    });
    applyComposition();

    // Auto-start the default microphone on page load — no source-picker
    // overlay. The browser shows its native permission prompt the first
    // time; returning users with permission granted just go straight in.
    // pickSource() re-shows the overlay only if mic start fails.
    renderMixer();   // show the SOURCES panel section up-front (even before/if mic starts)

    // Safari — iOS, iPadOS AND macOS — blocks getUserMedia outside a user
    // gesture, so auto-start always fails there (and on the Mac it left
    // users looping between a doomed auto-attempt and the start overlay).
    // Skip auto-start on all Safari and let the user tap Microphone — that
    // tap is the gesture WebKit needs.
    if (isIOS() || isSafari()) {
        overlay.classList.remove('hidden');
        setHint(t('Tap the Microphone button below to start — the browser only turns the mic on after you tap.'));
    } else {
        pickSource('mic', null, null, false);

        // Safety net: if the mic hasn't started within 3s (browser silently
        // blocked the prompt, or HTTPS not available, or user dismissed it),
        // surface the overlay so they can click Microphone to retry manually.
        setTimeout(() => {
            const audio = window.__audio;
            if (audio && audio.ready) return;   // mic is running — nothing to do
            if (micErrorShown) return;          // a precise reason is already shown — don't clobber it
            // Genuinely still pending: prompt left open/ignored, or silently stuck.
            overlay.classList.remove('hidden');
            setHint(t("Microphone didn't start. Click Microphone to retry, or check that the site is on HTTPS and microphone access is allowed."));
        }, 3000);
    }

    // Optional debug HUD — press D to toggle
    const debugEl = document.getElementById('debug');
    function drawDebug () {
        if (window.__audio && window.__audio.ready && debugEl.classList.contains('visible')) {
            const a = window.__audio;
            const bars = a.smoothedBands.map((v, i) => {
                const n = Math.round(v * 30);
                return `${i}: ${'█'.repeat(n).padEnd(30, '·')} ${v.toFixed(2)}`;
            }).join('\n');
            debugEl.textContent =
                `vol=${a.smoothedVolume.toFixed(3)}  onset=${a.onset ? 'YES' : '   '}\n${bars}`;
        }
        requestAnimationFrame(drawDebug);
    }
    drawDebug();
});

// Splice audio.tick() into the existing update loop without
// touching the loop itself: wrap `applyInputs` once at load.
const __origApplyInputs = applyInputs;
applyInputs = function () {
    if (window.__audio) window.__audio.tick();
    buildTend();
    if (window.__audio && window.__audio.ready) scrollHear(window.__audio);
    scrollTend();
    autoplayTick();
    washTend();
    __origApplyInputs();
};
