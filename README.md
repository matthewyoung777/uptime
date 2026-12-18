# Uptime — standalone version

The site also has a **Games** section at `games/`: multiplayer board games that use the same accounts. Each game lives in its own folder (`games/deep-drift/`), shares sign-in through `games/common.js`, and is listed on `games/index.html` — add new games to the `GAMES` list there.

Nine daily data center word games for your team. No Claude account needed: the first time someone opens the page, they type a name and they're in. Scores, Debug tags, votes and the leaderboard are shared through your Supabase project **uptime** (`wivnbhsowhojhtsoybnc`), which is already set up.

## Put it on GitHub Pages (about 5 minutes)

1. Sign in at github.com and create a new **public** repository, for example `uptime`.
2. On the repository page, choose **Add file → Upload files** and drag in `index.html` and `words.json`. Click **Commit changes**.
3. Go to **Settings → Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, pick the `main` branch and the `/ (root)` folder, and click **Save**.
4. After a minute or two the page shows your link, like `https://YOUR-NAME.github.io/uptime/`. Share that link with your coworkers.

To update the game later, upload a new `index.html` the same way.

## Good to know

- **Identity is per browser.** Each person's name and a secret key are saved in their browser. If they clear site data or switch computers, they'll sign up again as a new player. They can change their name any time on the Career tab.
- **Anyone with the link can join.** There's no password. That's fine for a team game, but don't post the link publicly.
- **The key in index.html is safe to publish.** It's Supabase's public "anon" key. Players can only change their own data, and only through database functions that check their secret key.
- **Free plan pausing.** Supabase pauses free projects after about a week with no activity. If the board stops loading after a holiday, open the project in the Supabase dashboard and click **Restore**.
- `supabase-setup.sql` is the database setup, kept for reference. You don't need to run it.
