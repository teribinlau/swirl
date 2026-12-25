#!/usr/bin/env bash
# The last step of the Apps workflow (.github/workflows/apps.yml): the installers it built go to a draft release.
#   pull request (or a manual run on another branch)  ->  the draft "app-preview", its installers replaced
#   main (a push that touches the apps, or a manual run)  ->  the draft "v<version>", version from app/package.json;
#                                                         publishing it creates that tag at the commit it was built from
#   tag v<version>                                    ->  the draft for that tag
# A release that is published already is never touched: on main that is simply nothing to do (raise the version in
# app/package.json and mobile/package.json for the next one); for a tag it is an error.
# Needs GH_TOKEN, REPO, DEFAULT_BRANCH, HEAD_SHA and, for pull requests, PR. The installers are found under ./out.
set -euo pipefail

mkdir -p installers
find out -type f \( -name '*.dmg' -o -name '*.exe' -o -name '*.AppImage' -o -name '*.apk' -o -name '*.ipa' \) -exec cp {} installers/ \;
ls -la installers

version=$(node -p "require('./app/package.json').version")
mobile=$(node -p "require('./mobile/package.json').version")
if [ "$version" != "$mobile" ]; then
    echo "::error::app/package.json is at $version and mobile/package.json at $mobile: give both the same version"
    exit 1
fi

if [[ "$GITHUB_REF" == refs/tags/v* ]]; then
    tag="${GITHUB_REF#refs/tags/}"; kind=tag
    if [ "$tag" != "v$version" ]; then echo "::error::the tag $tag is not the version in app/package.json ($version)"; exit 1; fi
elif [ "$GITHUB_EVENT_NAME" != pull_request ] && [ "$GITHUB_REF" = "refs/heads/$DEFAULT_BRANCH" ]; then
    tag="v$version"; kind=main
else
    tag=app-preview; kind=preview
fi

# is there a release for this tag already, and is it out?
draft=$(gh release view "$tag" --repo "$REPO" --json isDraft -q .isDraft 2>/dev/null || echo none)
if [ "$draft" = false ]; then
    case "$kind" in
        main)    echo "::notice::$tag is published already, so there is nothing to draft. For a new release, raise the version in app/package.json and mobile/package.json." ;;
        preview) echo "::warning::the preview release (app-preview) has been published, so it is left as it is. Delete it on the Releases page; the next pull request makes a new preview draft." ;;
        tag)     echo "::error::$tag is published already"; exit 1 ;;
    esac
    exit 0
fi

if [ "$kind" = preview ]; then
    title="Preview build — do not publish"
    if [ -n "${PR:-}" ]; then from="pull request #$PR"; else from="$GITHUB_REF_NAME"; fi
    printf 'Built by CI from %s at %s, for trying the apps before they are merged. Do not publish this one: the release to publish is the draft "SWIRL v%s". Delete this draft whenever you like.\n' "$from" "${HEAD_SHA::7}" "$version" > notes.md
else
    title="SWIRL $tag"
    row () { local f; f=$( (cd installers && ls -1 $2 2>/dev/null) | head -n 1 || true ); [ -z "$f" ] || echo "| $1 | \`$f\` |"; }
    android="Android"; ls installers/*-android-debug.apk > /dev/null 2>&1 && android="Android (debug build: no release key yet)"
    news="app/release-notes/$version.md"        # what is new in this version, if someone wrote it down
    {
        echo "SWIRL $version — audio-reactive fluid, as an app. 声音驱动的流体，做成了应用。"
        echo
        [ ! -f "$news" ] || { cat "$news"; echo; }
        echo "| | |"
        echo "|---|---|"
        row "macOS · Apple silicon" "*-mac-arm64.dmg"
        row "macOS · Intel" "*-mac-x64.dmg"
        row "Windows · x64" "*-x64.exe"
        row "Windows · Arm" "*-arm64.exe"
        row "Linux" "*.AppImage"
        row "$android" "*.apk"
        row "iOS (unsigned, for sideloading tools)" "*.ipa"
        echo
        echo "**First launch** of a build without a developer certificate: macOS — open it once, then System Settings → Privacy & Security → Open Anyway. Windows — More info → Run anyway. Android — allow installing apps from this source."
        echo
        echo "**第一次打开**（未签名的版本）：macOS 先打开一次，再到「系统设置 → 隐私与安全性」点「仍要打开」；Windows 点「更多信息 → 仍要运行」；Android 允许安装这个来源的应用。"
        echo
        # CI makes a new debug key for every debug build, and Android takes no update signed with another key
        if [ "$android" != Android ]; then
            echo "**Updating on Android**: uninstall the old version first; every debug build is signed anew, and Android does not install one over another. Settings saved in the app go with it. On a computer, install over the old version: the settings stay."
            echo
            echo "**从旧版更新**：Android 要先卸载旧版再装，因为每个测试包的签名都不同，系统不让直接覆盖；App 里存的设置会一起删掉。电脑上直接覆盖安装，设置会保留。"
            echo
        fi
        echo "https://swirl.ilililab.de"
    } > notes.md
fi
cat notes.md

if [ "$draft" = true ]; then
    # the draft is there: new notes, its target moved to this build (main), its installers replaced
    if [ "$kind" = main ]; then
        gh release edit "$tag" --repo "$REPO" --title "$title" --notes-file notes.md --target "$GITHUB_SHA"
    else
        gh release edit "$tag" --repo "$REPO" --title "$title" --notes-file notes.md
    fi
    for a in $(gh release view "$tag" --repo "$REPO" --json assets -q '.assets[].name'); do gh release delete-asset "$tag" "$a" --repo "$REPO" -y; done
else
    case "$kind" in
        preview) gh release create "$tag" --repo "$REPO" --draft --prerelease --title "$title" --notes-file notes.md ;;
        main)    gh release create "$tag" --repo "$REPO" --draft --title "$title" --notes-file notes.md --target "$GITHUB_SHA" ;;
        tag)     gh release create "$tag" --repo "$REPO" --draft --title "$title" --notes-file notes.md ;;
    esac
fi
gh release upload "$tag" installers/* --repo "$REPO" --clobber
echo "::notice title=Draft release::$tag — $(ls installers | wc -l) installers"
