<!-- FIREBASE_SETUP.md  [codebase: waterfront-racer] -->
# Firebase setup: leaderboard and visitor counter

The game saves race times and counts visitors in **Cloud Firestore**, straight from the
browser. There's no server code to run. The Firebase web settings are public by design, and
`firestore.rules` controls what anyone can read or write:

- Anyone can read the leaderboard and add one well-formed time.
- Nobody can edit or delete a time.
- Visitor counters can only ever go up by one.

Until the four `VITE_FIREBASE_*` values are set, the game keeps times on each player's own
device and hides the visitor count.

## 1. Create the project

1. Go to <https://console.firebase.google.com> and click **Create a project**. Name it,
   for example, `waterfront-500`. Google Analytics isn't needed.
2. In the left menu, open **Build › Firestore Database** and click **Create database**.
   - Location: **australia-southeast1 (Sydney)** is closest to Wellington.
   - Start in **production mode**. You'll replace the rules in step 3.

## 2. Register the web app and copy its settings

1. Click the gear next to **Project Overview**, then **Project settings**.
2. Under **Your apps**, click the **Web** icon (`</>`), give it a nickname, and click
   **Register app**. You don't need Firebase Hosting for this.
3. You'll see a `firebaseConfig` block. Copy four of its values into `.env` in the project
   folder (copy `.env.example` to `.env` first if you haven't):

   ```
   VITE_FIREBASE_API_KEY=AIza...
   VITE_FIREBASE_AUTH_DOMAIN=waterfront-500.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=waterfront-500
   VITE_FIREBASE_APP_ID=1:1234567890:web:abc123...
   ```

4. If the site is deployed (Vercel, Netlify, etc.), add the same four variables to its
   environment settings and redeploy.

## 3. Security rules

In **Firestore Database › Rules**, replace everything with the contents of `firestore.rules`
from this repo, then click **Publish**.

## 4. Leaderboard index

Firestore needs an index for "times for this circuit and lap count, fastest first".

- **Console:** in **Firestore Database › Indexes › Composite**, click **Add index**.
  - Collection ID: `leaderboard`
  - Fields: `layout` Ascending, `laps` Ascending, `time_ms` Ascending
  - Query scope: Collection
  - Click **Create**. It takes a minute or two to build.
- **Shortcut:** open the Leaderboard page once. The browser console shows a Firestore error
  with a link that creates exactly this index.

## 5. Check it

1. Restart `npm run dev`.
2. The bottom of the menu should show "Visitors: 1 · visits 1 · today 1".
3. Finish a race (1 lap is quickest), type three initials and click **Save time**. The finish
   panel should say "#1 on the all-time leaderboard".
4. In the Firebase console, **Firestore Database › Data** should now show a `leaderboard`
   collection and a `stats` collection.

## Optional: deploy rules from the command line

```
npm install -g firebase-tools
firebase login
firebase use --add                  # pick the project
firebase deploy --only firestore    # uploads firestore.rules and firestore.indexes.json
```

## Notes

- **Cost:** the free Spark plan includes 50,000 reads and 20,000 writes a day, which is
  plenty here. Each visit costs about 2 writes and 2 reads; each leaderboard view costs up
  to 20 reads.
- **Cheating:** the rules reject impossible times (under 30 s or over 10 min a lap), but
  someone determined could still post a fake time from the browser console. If that
  becomes a problem, turn on **App Check** (reCAPTCHA) in the console. You can delete bad
  entries in **Firestore Database › Data**.
- **Privacy:** no names, IP addresses or accounts are stored. Only three initials, the time,
  circuit, laps, car and year. The visitor count uses a random ID kept on the player's device
  to tell new visitors from returning ones.
