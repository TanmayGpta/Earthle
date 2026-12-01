<div align="center">

# 🌍 Earthle

**Spot it. Name it. Know the world.**

An interactive 3D spatial geography game built with Next.js and Three.js — identify countries, capitals, flags, and US states on a live WebGL globe. No sign-ups, no ads, no distance hints.

[![Play Live](https://img.shields.io/badge/Play%20Live-earthle.vercel.app-e5ff42?style=for-the-badge&labelColor=1c2c26)](https://earthle.vercel.app)

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-black?style=flat-square&logo=three.js)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)

</div>

---

## 🎮 Game Modes

| Mode | What You Do |
| :--- | :--- |
| **Atlas** | Identify glowing **countries**, **capitals**, or **50 US states & capitals** on a 3D globe. |
| **Flags** | Match national flags to their countries on a flat world map or directly on the 3D globe. |
| **Blitz** | One clock — type every country you know in any order and watch the map light up. |
| **Duel** | Share a room code for a real-time 15-minute head-to-head match on the same seed. |

### Ways to Play
* **Typing** — Pure recall with accent-insensitive and shorthand matching (plus dual state + capital inputs for US States).
* **Multiple Choice** — Four regional look-alike options with `1`–`4` keyboard shortcuts.
* **Picking on the Globe** — Given a country, capital, state, or flag, locate it directly on the 3D globe (click once to highlight & extrude, click again or press `Enter` to confirm).

---

## ✨ Highlights

* **3D WebGL Globe & 2D Flat Map** — Smooth camera choreography with `globe.gl` / Three.js, plus pan-and-zoom `d3-geo` cartography for Blitz and Flags.
* **US States Subdivision** — Dynamically splits the United States into all 50 individual state boundaries in US States mode while keeping it unified everywhere else.
* **Interactive Review Atlas** — Spin and hover over answered territories anytime to inspect their flag, capital, and trivia.
* **Zero Friction** — Runs entirely in the browser with no accounts, no tracking bloat, and fresh random seeds every run.

---

## 🚀 Run Locally

```bash
git clone https://github.com/TanmayGpta/Earthle.git
cd Earthle
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 📄 License

Licensed under the [MIT License](LICENSE).
