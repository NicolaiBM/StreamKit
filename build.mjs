import { build } from "esbuild";
import { readFileSync } from "node:fs";

const packageJson = JSON.parse(
    readFileSync(
        new URL("./package.json", import.meta.url),
        "utf8",
    ),
);

await build({
    entryPoints: ["src/main.ts"],
    outfile: `dist/${packageJson.displayName}.user.js`,
    bundle: true,
    minify: false,
    platform: "browser",
    target: "es2022",
    format: "iife",
    charset: "utf8",
    logLevel: "info",

    define: {
        __VERSION__: JSON.stringify(packageJson.version),
        __NAME__: JSON.stringify(packageJson.displayName),
    },

    banner: {
        js: `// ==UserScript==
// @name         ${packageJson.displayName}
// @namespace    https://github.com/NicolaiBM/StreamKit
// @version      ${packageJson.version}
// @description  Modular Twitch automation framework
// @author       NicolaiBM
// @match        https://www.twitch.tv/*
// @match        https://nicolaibm.github.io/StreamKit/oauth/callback.html*
// @run-at       document-idle
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.registerMenuCommand
// @grant        GM.xmlHttpRequest
// @grant        GM.listValues
// @grant        GM.addValueChangeListener
// @grant        GM.removeValueChangeListener
// @connect      id.twitch.tv
// @connect      api.twitch.tv
// @license      GPL-3.0-only
// @homepageURL  https://github.com/NicolaiBM/StreamKit
// @supportURL   https://github.com/NicolaiBM/StreamKit/issues
// @noframes
// ==/UserScript==`,
    },
});