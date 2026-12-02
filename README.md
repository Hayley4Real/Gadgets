# Glen —- An attempt to catch lost time and fight time-blindness
Glen keeps the time you lose, so you can give it a name, and when you look back, you'll find none of it was lost.

## Timer

The window stays above your other windows. It stays above a fullscreen space too. There is no window frame. Drag it by the dark panel.

Up counts from zero. Down is the flap clock.

Type a name for the stretch. Press Return. Names you have used come back, and you can pick one. Start with no name, and Glen asks you to name it first. A countdown shorter than a second asks you to set a length first.

Start begins the stretch. Pause holds it. Resume continues it. End saves it. If the cursor is not in the name field or on the clock, the space bar starts or pauses.

Click the clock, or one flap. Type the digits. The buttons 15, 25, and 45 set the minutes. Seconds shows the seconds, or hides them. At zero, the clock says Done.

![The timer, counting down](docs/demo/glen-demo-timer.png)

## Thin bar

Minimize shortens the window to a thin bar of the same width. The bar shows the time and the name. Click the bar to open the timer again. The × in the corner quits. It quits from the full timer too.

![The thin bar](docs/demo/glen-demo-mini.png)

Day opens the day view. Command-D does the same. The Window menu has Day and Minimize as well.

## Away from the keyboard

A count-up leaves out sleep, a closed lid, and the lock screen. If the Mac stays awake and you do not touch the mouse or the keyboard for five minutes, Glen marks that stretch from the moment you stopped. When you come back, Glen asks whether to keep the stretch or drop it. The stretch stays unless you drop it. A countdown is left alone.

## The day

The day opens on a timeline. The line runs from the start of the day to the end. It starts at 07:30 and ends at 22:30. Time you have named sits on the line. A stretch that is still running sits there too.

The heading above the line is Hours. Earlier moves to the previous day. Later moves to the next day.

Under the line, the week is seven columns. Click a column to open that day. A mark on the columns is the day's target. It starts at 6 hours. Click the mark and type another length, such as 5h or 7h 30m.

Beneath the week, one side is headed Day. It shows this day by name. The other side is headed Week. It shows this week by name.

![Monday from 07:30 to 22:30, with Lost time still open](docs/demo/glen-demo-day.png)

## Hours

Hours, on the timeline, is the range of this day. Click it. The card is titled Day hours. The fields are labeled Start and End.

![Setting the hours of the day](docs/demo/glen-demo-bounds.png)

## Lost time

A meeting already on the calendar keeps its title. It has its own stretch. Every other stretch inside the day's hours is Lost time, until you name it.

Glen does not guess what Lost time was. It does not read the app, the site, or the window.

Click a stretch of Lost time. Pick a name you already use. Or type a new name. The field for that name is labeled Tag. Keep lost time closes the card. The stretch stays Lost time.

![Naming a stretch of Lost time](docs/demo/glen-demo-tag.png)

## A cut

You can cut one stretch of Lost time into two. Glen offers one time. The button reads Cut at, then that time. Take it. Or type a different time. The field for your time is labeled Cut time. Choose the part before that time, or the part after it. Name the part you chose. The other part stays Lost time. One cut is enough.

![Lost time before a cut](docs/demo/glen-split-before.png)

![Cut at 10:30, with a field for another time](docs/demo/glen-split-cut.png)

![One part named, the other still Lost time](docs/demo/glen-split-after.png)

## A named stretch

Click a stretch that already has a name. Change the name, the start, or the end. Delete removes it.

## Sync

Working on it.

## Run

You need macOS and Node.js 18 or newer.

```bash
npm install
npm start
```

`npm install` downloads Electron. The first launch is unsigned, so macOS may refuse it. If it does, open System Settings, then Privacy & Security, then Open Anyway.

The history stays on this Mac. Glen creates that folder when it saves.

```text
~/Library/Application Support/Glen/glen-data.json
```

```bash
npm test
```
