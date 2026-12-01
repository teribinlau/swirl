// How the desktop app is packaged (electron-builder): a .dmg for Macs (Apple silicon and Intel), an installer for
// Windows (x64 and Arm), an AppImage for Linux.
//
// Signing is optional. Without certificates the Mac app is signed ad hoc (Apple silicon will not run an app that is
// not signed at all) and the Windows installer is not signed: both then warn on first launch (see README.md).
// With certificates in the environment, the build signs, and on a Mac also notarizes:
//   macOS    CSC_LINK + CSC_KEY_PASSWORD (a Developer ID Application certificate, .p12), and for notarization
//            APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID
//   Windows  WIN_CSC_LINK + WIN_CSC_KEY_PASSWORD (or CSC_LINK + CSC_KEY_PASSWORD on a Windows machine)
const macCert = !!(process.env.CSC_LINK || process.env.CSC_NAME);
const notarize = macCert && !!(process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID);

module.exports = {
    appId: 'de.ilililab.swirl',
    productName: 'SWIRL',
    copyright: 'Copyright © 2026 ilililab',
    directories: { output: 'dist', buildResources: 'build' },
    files: ['main.js', 'preload.js', 'package.json', 'www/**/*'],
    artifactName: 'SWIRL-${version}-${os}-${arch}.${ext}',
    publish: null,
    mac: {
        category: 'public.app-category.music',
        target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
        icon: 'build/icon.icns',
        identity: macCert ? undefined : '-',
        hardenedRuntime: macCert,
        entitlements: 'build/entitlements.mac.plist',
        entitlementsInherit: 'build/entitlements.mac.plist',
        notarize,
        extendInfo: {
            NSMicrophoneUsageDescription: 'SWIRL listens to the microphone and draws what it hears. Nothing is recorded or sent anywhere.',
        },
    },
    dmg: {
        title: 'SWIRL',
        contents: [{ x: 150, y: 190 }, { x: 390, y: 190, type: 'link', path: '/Applications' }],
        window: { width: 540, height: 380 },
    },
    win: {
        target: [{ target: 'nsis', arch: ['x64', 'arm64'] }],
        icon: 'build/icon.ico',
    },
    nsis: {
        buildUniversalInstaller: false,   // one installer per architecture, not one with both in it
        oneClick: true,
        perMachine: false,
        artifactName: 'SWIRL-Setup-${version}-${arch}.${ext}',
        shortcutName: 'SWIRL',
    },
    linux: {
        target: [{ target: 'AppImage', arch: ['x64'] }],
        executableName: 'swirl',
        category: 'AudioVideo',
        icon: 'build/icon.png',
        synopsis: 'Audio-reactive fluid',
    },
};
