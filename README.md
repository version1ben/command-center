# Command Center

A personal control center for sleep, workouts, coding time and Depop revenue.

## Put it on your website
Upload `index.html`, `styles.css`, `app.js`, `world.js`, `sound.js` and the whole `scenes` folder to the same place, keeping the folder structure. There is nothing to build or install.

Opening `index.html` straight from disk shows a still background. The slow pan only runs from a website (or a local server).

Do not upload backup files (`command-center-DATE.json`): they contain your real entries.

## Where entries are stored
In the browser you log them in (`localStorage`). They are not uploaded, so a phone and a laptop each keep their own copy, and clearing site data erases them. Use the menu (top right) to export or import a backup.

## Sound
Ocean waves and ambient chords are made live by `sound.js`; there is no audio file. They fade in on the first click or key press (browsers block sound before that), and the waves button turns them off or on. Your choice is remembered.

At the top of `sound.js`, `LEVEL` is the overall volume, and `WAVES` and `MUSIC` balance the two.

## Tuning
In `app.js`, `BANDS` sets the sleep score colors. Scores are typed in, never calculated.

In `world.js`, `PAN` is how many seconds a full left-to-right pan takes, and `VIEWS` sets where each scene points, how far it drifts (`sweep`) and how zoomed out it is (`fov`, higher is wider).
