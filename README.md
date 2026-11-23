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

The day view shows the week as columns, with a mark labeled as the day’s target. It starts at 6h. Click the mark and type another, such as 5h or 7h 30m. The selected day is a timeline. A block you timed sits on it, including one that is still running. A meeting already on Google Calendar keeps its title in its own stretch. Every other stretch on that span is a gap, called 丢了, until you name it. Click the gap and pick a few words, or type them, and it becomes a tagged block. Leave it, and it stays 丢了. Click a block to change its tag or its times, or to delete it. If you were awake before the first block, set that time and the stretch in front of it is a gap too. Glen does not guess what a gap was, and it does not read the app, the site, or the window. The day and the week still split across tags.

## Where the history lives

```text
~/Library/Application Support/Glen/glen-data.json
```

## Sync

The default is **On this Mac**. Choose Google Calendar or Grok in the day view. Glen ships with no client id, client secret, or API key.

### Google Calendar

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the Google Calendar API.
2. Create an OAuth client of type **Desktop app**.
3. In Glen, choose Google Calendar, paste the client id and secret (or import the JSON), and press Connect.
4. The browser signs you in. Glen listens on `http://127.0.0.1` with PKCE. The scope is `https://www.googleapis.com/auth/calendar.events`.

Each tagged block is created once and updated in place.

### Grok

1. Create an API key at [console.x.ai](https://console.x.ai/).
2. In Glen, choose Grok, paste the key, and press Save.
3. Glen uploads `glen-YYYY-MM-DD.md` and replaces that day’s file.

A management key and collection are optional, so the same file can be searched in Grok.

## Tests

```bash
npm test
```
