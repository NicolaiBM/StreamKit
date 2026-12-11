import { build } from "esbuild";

await build({
    entryPoints: ["src/main.ts"],
    outfile: "dist/StreamKit.user.js",
    bundle: true,
    minify: false,
    platform: "browser",
    target: "es2022",
    format: "iife",
    charset: "utf8",
    logLevel: "info",
    banner: {
        js: `// ==UserScript==
// @name         StreamKit
// @namespace    https://github.com/NicolaiBM/StreamKit
// @version      0.1.0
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