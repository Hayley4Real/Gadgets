# Glen

A quiet timer for a Mac. It sits above your other windows. You count up, or count down on a split-flap clock, and you name what the time was for. The day view reads that time. Nothing is sent anywhere unless you choose Google Calendar or Grok.

## Run it on a Mac

You need macOS and Node.js 18 or newer. In this folder:

```bash
npm install
npm start
```

`npm install` downloads Electron. The first launch is an unsigned copy of that binary, so macOS may refuse it. If it does: System Settings → Privacy & Security → Open Anyway. From this folder you can also run:

```bash
xattr -dr com.apple.quarantine node_modules/electron
```

The timer is a frameless window. Drag it by the dark panel. It stays on top of other windows, including fullscreen spaces. **Day**, or Command-D, opens the larger day view.

**Minimize** shortens the window to a thin bar of the same width. The bar shows the time and the tag. Click the bar to open the timer again. A small × in the corner quits, on the full timer and on the bar.

## Timing

Type a tag and press Return. **Start** begins the block. **Pause** holds it. **End** saves it.

**Up** is a stopwatch. **Down** is the flap clock. Click the clock, or one flap, and type the digits. **15**, **25**, and **45** set minutes. **Seconds** shows or hides the seconds flaps. When a countdown reaches zero, the clock shows Done.

A count-up leaves out sleep, a closed lid, and the lock screen on its own. If the Mac stays awake and you do not touch the mouse or the keyboard for 5 minutes, Glen marks that stretch from the moment you stopped. When you come back it asks whether to keep it. The stretch stays unless you drop it. A countdown is left alone.

The day view leads with that day’s timeline. Click Start and End to set how far the day runs. A block you timed is registered time, including one that is still running. A meeting already on Google Calendar keeps its title in its own stretch. Every other stretch inside those bounds is lost time until you give it a tag. Click it and pick a tag you already use, or type a few words. Leave as lost time, and it stays lost time. Type a time to cut one stretch in two, then name one piece. The other piece stays lost time. Click a block to change its tag or its times, or to delete it. Below the timeline, the week is columns with a mark labeled as the day’s target. It starts at 6h. Click the mark and type another, such as 5h or 7h 30m. The day and the week still split across tags. Glen does not guess what lost time was, and it does not read the app, the site, or the window.

## Pictures

A countdown, the thin bar, and one Monday from 07:30 to 22:30. Lost time is still open in two of them.

![Countdown with seconds](docs/demo/glen-demo-timer.png)

![Thin bar](docs/demo/glen-demo-mini.png)

![The day, timeline first](docs/demo/glen-demo-day.png)

![Choosing a tag for lost time](docs/demo/glen-demo-tag.png)

![Setting the start and end](docs/demo/glen-demo-bounds.png)

![Lost time before a cut](docs/demo/glen-split-before.png)

![Choosing where to cut](docs/demo/glen-split-cut.png)

![One piece tagged, the other still lost time](docs/demo/glen-split-after.png)

## Where the history lives

```text
~/Library/Application Support/Glen/glen-data.json
```

## Sync
Working on it

## Tests

```bash
npm test
```
