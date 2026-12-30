# queerpostbox.com
🚧 Under Construction 🚧

## Development

Install dependencies and set up git hooks:
```bash
mise install && mise run setup
```

Start the development server:
```bash
bundle exec jekyll serve
```

The site will be available at `http://localhost:4000`

## Images

Put postcard images in `assets/postcards/` (other images in `assets/images/`) as PNG or JPG, at any size. On every build, CI runs `npm run images`, which makes small WebP versions (480, 960 and 1600 px wide, never larger than the original) in `assets/optimized/`. The pages then load the size that fits the screen. These copies are not committed.

To see them locally, run `npm run images` before `bundle exec jekyll serve`. Without it the site just shows the originals.

## Tests

CI checks every pull request before it can merge: the code style, the build, links and images, and a few browser tests of the postcards on a phone and on a computer. To run them locally:

```bash
npm run lint
npx playwright install chromium   # once
npm test
```

The browser tests are in `tests/`. They use their own postcards from `tests/fixtures/_posts`, so adding or removing real postcards doesn't affect them. If a test fails in CI, its screenshot is under "Artifacts" on the run's page.
