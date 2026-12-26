# Local setup

1. Edit only `profile/config.json` for your profile text, projects, stack, links and colours.
2. Add your portrait as `profile/photo.jpg` (square or portrait works; Sharp crops it to a 40×40 pixel grid). If no photo is present, the renderer uses a neutral pixel-art placeholder.
3. Install the pinned dependencies and generate `package-lock.json`:

   ```bash
   npm install
   ```

4. Fetch public GitHub data and render both themes:

   ```bash
   GITHUB_TOKEN=your_token npm run build
   ```

   Without `GITHUB_TOKEN`, fetching exits cleanly and the renderer labels sample metrics. The GitHub Actions workflow uses its built-in token.

5. Preview locally:

   ```bash
   npm run preview
   ```

   Open `http://localhost:4173`.

The workflow runs on a daily schedule, manual dispatch, and profile source changes. It installs dependencies, fetches data, renders the cards, and commits only generated README/cards plus the lockfile if it changed.
