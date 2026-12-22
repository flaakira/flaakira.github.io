---
layout: post
title: "Torres: A Web App for My LED Tower Lamps"
subtitle: "Controlling two Bluetooth lamps from the browser, without the original phone app"
date: 2026-12-22
categories:
- javascript
- bluetooth
- side-project
---

I have two LED tower lamps at home that could only be controlled from a phone app. I wanted to manage them from my computer too, so I worked out how they communicate over Bluetooth and built **Torres** ("towers" in Portuguese), with Claude Code as my coding partner.

👉 **[Open Torres](https://flaakira.github.io/torres-led/)** (password protected, because it is set up for the lamps in my home)

![Torres app showing two LED towers running a rainbow effect](/img/posts/torres-led.jpg)

## What it does

- 🎨 **Color and brightness:** a color wheel, ready-made colors, and control of one tower or both.
- ✨ **213 built-in effects:** each one has an animated preview, so I can choose by look instead of by name.
- 🎬 **Scenes:** sequences of colors, effects and pauses, with their own duration, order and repetition. Each tower can follow its own sequence.
- ⏰ **Schedules:** on and off times are stored in the lamp itself, so they work with the computer turned off.
- 🎵 **Music mode:** the microphone listens to the music and the colors follow it.
- ⚠️ **Connection alerts:** if a change does not reach the lamp, the app says so and sends it again when the connection returns.

## What I learned

- **Reading the protocol:** each command is a short message of 9 bytes. Notes from other people who studied similar lamps gave me a starting point, and I confirmed the commands on my own towers.
- **Wrong colors:** green and blue were swapped on my lamps. The app corrects this before sending each color.
- **Busy airwaves:** I live in an apartment building full of smart devices, and commands sent too quickly piled up. Sending them more slowly made the lamps respond faster.
- **Knowing the limits:** I tested whether each LED could have its own color. The original controller does not support it.

## How it works

The app runs entirely in the browser and talks directly to the lamps using Web Bluetooth. There is no server, and nothing is uploaded. It needs Chrome or Edge on a computer, or Chrome on Android. It does not work in Safari on iPhone, which has no Web Bluetooth support.

## Tools & skills

JavaScript · Web Bluetooth · Python (protocol testing) · reverse engineering · Progressive Web App · GitHub Pages · product design and iterative development

*Torres is an independent project, not affiliated with the maker of the lamps or of their original app.*
