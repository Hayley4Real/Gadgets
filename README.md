# Glen

A quiet timer for a Mac.

## Timer

Count up, or count down on the flap clock, name the tag, and keep the window above the others.

![Countdown on the flap clock](docs/demo/glen-demo-timer.png)

## Thin bar

Minimize leaves a thin bar with the time and the tag, and a click opens the timer again.

![The thin bar](docs/demo/glen-demo-mini.png)

## Day

The day is a timeline of the time you named, from the start of the day to the end.

![The day, from morning to evening](docs/demo/glen-demo-day.png)

## Hours

Hours sets when this day starts and when it ends.

![Hours for this day](docs/demo/glen-demo-bounds.png)

## Lost time

A stretch with no tag is Lost time, and you pick a tag you already use or type a Tag.

![Choosing a tag for Lost time](docs/demo/glen-demo-tag.png)

## Cut

Cut at the offered time, or type a Cut time, then give one part a Tag, and Keep lost time leaves the other part unnamed.

![Lost time before the cut](docs/demo/glen-split-before.png)

![Cut at, or a Cut time you type](docs/demo/glen-split-cut.png)

![One part tagged, the other still Lost time](docs/demo/glen-split-after.png)

Glen does not guess what Lost time was, and it does not read the app, the site, or the window.

## Sync
Working on it

## Run

On a Mac with Node.js 18 or newer:

```bash
npm install
npm start
```

If macOS blocks the first launch, choose Open Anyway under Privacy & Security. The history stays in `~/Library/Application Support/Glen/glen-data.json`.

```bash
npm test
```
