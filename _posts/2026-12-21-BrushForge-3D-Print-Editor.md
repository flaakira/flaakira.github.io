---
layout: post
title: "BrushForge: A Free, Paint-Style Editor for 3D Printing Files"
subtitle: "Color, cut, combine and draw on STL and 3MF models, online or as a Windows app"
date: 2026-12-21
categories:
- 3d-printing
- javascript
- side-project
---

I print on a Bambu Lab printer, and I often need a small change to a model: recolor one piece, remove a loose part, add a name or cut off a corner. Full CAD software is a lot for that. I wanted something closer to Microsoft Paint, but for 3D files. So I built **BrushForge**, with Claude Code as my coding partner.

👉 **[Use BrushForge online](https://flaakira.github.io/brushforge/)**
👉 **[Download the Windows installer](https://github.com/flaakira/brushforge/releases/latest/download/BrushForge-Setup.exe)**
👉 **[See the code on GitHub](https://github.com/flaakira/brushforge)**

![BrushForge editor with colored shapes on the print bed](/img/posts/brushforge.png)

## What it does

- 🎨 **Color:** pick a color and the selected part changes. You can also fill single faces, and add or remove colors from the palette. Colors are kept in the 3MF file.
- 🧩 **Loose sections:** the app finds the sections of a model that don't touch each other and lists them, so you can select, recolor or delete just one.
- ✂️ **Cut:** use scissors with an adjustable diameter, cut out an area, or split a part in two.
- ✏️ **Draw:** start a line on the model and it extends with the same height.
- ⭐ **Shapes and text:** a gallery of 148 shapes, similar to the one in Word, as full shapes or outlines only, plus 3D text.
- 📐 **Dimensions:** resize by mm or %, with or without keeping proportions.
- 🕘 **Editable history:** every action is a step you can go back to or delete, inspired by the applied steps in Power BI's Power Query.

## How to try it

1. Open the [online version](https://flaakira.github.io/brushforge/) in Chrome or Edge on a computer.
2. Drag an STL, 3MF or OBJ file onto the page, or start with a shape.
3. Make your changes and save as **3MF** (with colors) or **STL** (shape only).
4. Open the file in your slicer and print.

Your files are not uploaded: everything runs in your browser. The app is available in English, Portuguese, Spanish and Chinese, with light and dark modes.

The Windows installer is not digitally signed, so Windows may show an "unknown publisher" warning.

## Tools & skills

JavaScript · Three.js (3D view) · Manifold (solid geometry, WebAssembly) · GitHub Actions (automated installer) · GitHub Pages · product design and iterative development

*This is version 1.0. If you try it, I'd love to hear what you would add.*

*BrushForge is an independent project, not affiliated with Microsoft or Bambu Lab.*
