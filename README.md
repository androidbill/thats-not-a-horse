# That's Not a Horse

A party drawing game for 3 to 12 phones. Pick a secret phrase, draw it, pass it on, guess what you were
passed, and unfold the results together. It installs on iPhone and Android from the browser.

Plain HTML, CSS and JavaScript with no build step. The name, artwork, code and phrases are original.

## 1. Turn on multiplayer (Firebase, free plan)

1. Go to https://console.firebase.google.com and choose **Create a project**. Analytics is not needed.
2. Open **Authentication**, choose **Get started**, then enable **Anonymous** under Sign-in method.
   Players never see a login.
3. Open **Realtime Database** (not Firestore), choose **Create database**, pick the region nearest your
   players, and start in **locked mode**.
4. On the database's **Rules** tab, replace everything with the contents of `database.rules.json` and publish.
5. Open **Project settings**, add a **Web app**, and copy the `firebaseConfig` object it shows you.
   Paste it into `js/config.js`:

```js
export const firebaseConfig = {
  apiKey: '...',
  authDomain: '...',
  databaseURL: 'https://...',
  projectId: '...',
  appId: '...',
};
```

`databaseURL` must be there. If it is missing, create the database first and copy the config again.
These values are public by design. The rules from step 4 are what protect the data.

The free plan allows 100 phones connected at once. Check the Firebase pricing page for current limits.

## 2. Publish on GitHub Pages

Push this folder to a GitHub repository, then open **Settings > Pages**, choose **Deploy from a branch**,
and pick `main` and `/ (root)`. The game appears at `https://YOUR-NAME.github.io/REPOSITORY/`.

## 3. Install on phones

- **iPhone:** open the link in Safari, tap Share, then Add to Home Screen.
- **Android:** open the link in Chrome, tap the menu, then Install app or Add to Home screen.

On Android, the home screen offers an Install banner on its own (Not now hides it for a week).
Installing is optional. Scanning the room's QR code plays straight in the browser.

## Versions

The version number is in `js/version.js`, written as `YEAR.MONTH.DAY.NUMBER`, for example `2026.12.18.01`.
The number counts that day's releases (`.01`, `.02`). Change it for each release, then tag it with `git tag v2026.12.18.01`.
For every change, run `node dev/bump.mjs`: it adds one to the number, and starts again at `.01` on a new day.
The version shows at the top of the home screen and in the About box. When the app opens, or a phone returns to it,
it compares its version with the published one, and offers a Refresh button if a newer one is out.

## Changing the phrases

Edit `js/prompts.js`. Each line is one phrase, up to 60 characters.

## Testing on one computer

`node dev/serve.mjs`, then open http://localhost:8123/dev/table.html for four phones on one page.
Use `?n=3` to change how many. Type `await bot.play()` in the browser console to watch a whole match.

`node --test tests/game.test.mjs` checks the game rules. To check the database rules with the Firebase tools
(version 15 and later needs Java 21):

```
firebase emulators:exec --project demo-horse "node --test tests/rules.test.mjs"
```

## What is in the game

- **Phrase packs:** Everyday silly, Animals, Food, Holidays, Fantasy, Movie Scenes, Office Life, a mix of all the family packs, and Adults (18+). The host can add up to 20 phrases of their own in the lobby.
- **Game modes:** Classic, Blind (you cannot see your lines), Black and white, Upside down, and Mystery (a different twist each turn). Paces: No timer, Normal, Quick and Blitz.
- **Drawing tools:** pen, paint bucket, line, box and circle, undo and redo, 17 colours and an eraser.
- **Fun:** sound effects and vibration (both can be switched off), confetti and a crown for the winner, five colour themes, silly avatars with hats and glasses, random silly names, and awards at the end of each round.
- **Share:** every finished strip can be saved or shared as a picture.
- **My stats:** rounds, stickers and wins, kept on the phone only.

Sounds are made in the browser, so there are no audio files to host. Settings and stats live in the phone's own storage.

**Our room:** in a room, Menu then "Make this our room" saves its code on that phone. The home screen then shows an "Our room" button. It joins the room, or sets it up again with the same code if it has been cleared away, so the group can keep using one code and old links and QR codes keep working.

**TV screen:** open the game in a TV's browser (or cast a browser tab) and tap "Use as a TV", or go to `?tv=` on the site. Type the room code from a phone, or in a room use Menu then "Show on a TV" to get an address with the code filled in. The TV shows the code and QR, who is still drawing, each strip as it unfolds, and the scores. It only watches: it cannot play, give stickers or move the game on. It marks itself in `rooms/CODE/tvs`, which the rules let it read the room through.

**More ways to play:** Panic pace (each turn is shorter than the last), Two teams (stickers add up per team, teams are picked each round), a gallery after every round where everyone picks a favourite strip (the strips are cleared when the next round starts, so use "Save" on the ones you want to keep), and a "Rematch with the same crew" button for the host.

**Pictionary duel (2 players):** pick "Pictionary duel" under Game in the lobby when exactly two people are in the room. One draws a secret phrase and the other watches the strokes appear live and types guesses. The drawer's phone judges the guesses (case, spacing and one small typo are forgiven). Faster guesses score more, for both players. Hints appear as the time runs low, and you swap roles every turn for six turns. A TV screen shows the live drawing and the guesses.

**The group's memory:** the Hall of Fame keeps the most-stickered strip of every round (plus gallery favourites and anything you press "Keep" on), and a monthly season table tracks stickers and wins. "Finish the night" runs an awards show. This history outlives the room. It is stored under a long random id that only phones which played with the group know.

**Extra mischief:** "Surprise rounds" turns some drawing turns into one-line, 15-second or wrong-hand challenges. "Sabotage cards" gives each player one card per round to use on someone's next drawing. "Inside jokes" deals your group's old phrases and wildest guesses back as prompts. Playing also unlocks new hats and a gold theme (see "My stats").

**Daily doodle:** one phrase a day, the same for everyone. Draw it when you like, then see and vote on your group's drawings. Others appear only after you hand yours in.

**Renaming:** the host can rename any player, from the lobby list or from Menu, "Rename a player", at any point in a game.

**Room codes** are five-letter words, such as HORSE. Four-letter codes saved earlier as "Our room" still work.

**Updates:** an older copy updates itself when it is on the home screen, in the lobby or running as a TV. It never reloads during a game; it waits until you are next in one of those places.
