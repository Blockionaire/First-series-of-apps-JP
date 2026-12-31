# Goals

What you are working towards and what you are learning, on one line of time.

Not a task manager. A period (a year, a quarter, a summer) holds a handful of
goals. Each goal has milestones to reach, numbers to watch and a weekly rhythm
to keep. You log what you did; the app does the arithmetic.

## Your goals are not in this repository

The code is public, what you type is not. The app starts empty, and everything
you add is stored in your browser. If you sign in, a copy goes to a database
where row-level security only ever returns your own rows (`supabase.sql`).

**Never commit goals, backups or examples with real content to this folder.**
To start with a prepared set, open it in the app: *Settings → Open a goals
file*. The `.gitignore` here keeps `goals-*.json` out.

## Screens

- **Today** — the week so far, this week's rhythm with a plus to log each one,
  what comes up next, and this month's topic.
- **Year** — every goal on the same scale of time, with its milestones as
  points on the line and a marker for today. Other periods open from here.
- **Log** — the plus. Kinds of log are grouped by goal; the ones with nothing
  to fill in take one tap and can be undone.
- **Learn** — a topic a month, cut into parts, with links and notes.
- **Review** — three questions a week and three a month, with the figures
  filled in.

A period takes over by itself on the day it starts. A goal can be copied to
another period from its edit screen.

### Kinds of log

A few general ones are built in. Anything else you make up yourself, from the
form for a number or a weekly rhythm (*Something new…*). Those definitions are
part of your data, not of the code.

## Syncing between devices

Fill in `supabase-config.js`, run `supabase.sql` once in the project's SQL
editor, and add this app's address followed by `**` to the redirect URLs under
Authentication. The comments in `supabase-config.js` walk through it.

Sign in first on the device that has your goals. A device that has never been
used takes over what is in the cloud; one you have used merges with it. Per
record the last change wins, and deletes leave a marker behind so another
device does not bring them back.

The key in `supabase-config.js` is the publishable one and belongs in a web
app. **Never** put a secret or `service_role` key there.

## Technical

Plain files: no build step, no dependencies, nothing loaded from elsewhere.

```
index.html              the shell
css/app.css             the design, light and dark
fonts/                  Archivo (SIL Open Font License)
js/app.js               routing and navigation
js/store.js             all data and every change to it
js/progress.js          the arithmetic
js/cards.js             pieces shared by the screens: head, year line, rows
js/forms.js             every add and edit
js/log.js               logging
js/importer.js          backups and goals files
js/charts.js            the line and the bars
js/gestures.js          swiping, always next to a button that does the same
js/db.js  js/sync.js    IndexedDB, and Supabase on top of it
js/data/types.js        the built-in kinds of log
js/views/*.js           one file per screen
sw.js                   offline: network first, cache second
```

Hosted on GitHub Pages, straight from this folder.
