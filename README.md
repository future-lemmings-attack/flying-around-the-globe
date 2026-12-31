# Flying Around the Globe

A simple browser-based flight over the Earth, with a chase camera and clouds
that dissipate as you fly through them.

## Getting started

You need Bash, nvm, Node.js 24 and Graphify available in your PATH.
Use Node.js 24.x for local development and deployments; the package requires
Node.js 24 or newer. See [CI and deployment setup](docs/ci.md) for Cloudflare
configuration. Install Graphify, for example with
[pipx](https://pipx.pypa.io/stable/installation/):

```bash
pipx install graphifyy
graphify --help
```

If the `graphify` command is not found, add the pipx command directory to your
PATH (`pipx ensurepath`) and open a new terminal. The application does not
start without Graphify, and the start script does not install it
automatically.

```bash
npm install
npm run dev
```

Open the address shown in the terminal, choose the graphics quality and press the start
button. The plane flies straight on its own;
**A** and **D** turn left and right, **W** speeds up and **S** slows down. **F**
flips the plane upside down, **E** starts a loop or a roll, and **G** switches the
pink smoke on and off (see [Aircraft](docs/aircraft.md)). The compass
in the bottom-right corner shows the direction of travel relative to
geographic north (see [Compass HUD](docs/compass.md)). Clouds that the plane touches
drift away and disappear (see [Clouds](docs/clouds.md)).

## Developer documentation

- [Architecture](docs/architecture.md): startup, the frame loop and the modules
- [Development scripts](docs/development.md): `start.sh` and the knowledge graph script
- [Device checks](docs/device-checks.md): the manual checks of the controls on real devices
- [Controls](docs/controls.md): joystick or keyboard, and how the game chooses
- [Graphics quality](docs/graphics-quality.md): the probe and the recommended detail level
- [Earth surface](docs/earth-surface.md): the globe, its maps and shaders
- [Day and night](docs/day-night.md): the Sun, the twilight and the light of every layer
- [Ocean](docs/ocean.md): the moving waves, the glint and the foam
- [Terrain](docs/terrain.md): the mountains, their shading and the height of the ground
- [Rivers](docs/rivers.md): the rivers on the terrain, their width and their switch
- [Destination](docs/destination.md): the choice of a city, its pin, the arrow to it and the names of the cities
- [Loading screen](docs/loading-screen.md): the status until the first playable frame
- [Startup performance](docs/startup-performance.md): startup times in the terminal
- [Performance](docs/performance.md): the report during the flight and the benchmark
- [Performance baseline](docs/performance-baseline.md): measured devices and their results
- [Browser tests](docs/browser-tests.md): running and writing Playwright tests
- [Logic coverage](docs/COVERAGE.md): measured modules and thresholds
- [Continuous Integration](docs/ci.md): the CI workflow and the deployment
- [Other GitHub workflows](docs/workflows.md): release, branch rules and security checks

## Checks

The application and the tests are written in TypeScript. Type checking:
`npm run typecheck`; running the tests: `npm test`. `npm run build` creates the
production build after type checking, and `npm run preview` serves that build locally.

`npm run check:earth` checks your local copy of the Earth asset package, which is
not in Git. `npm run check:earth:lock` checks only the format of the version lock
and needs no package. Unpack the package into `local-assets/earth-<version>`:
`npm run dev` serves it without a network connection, and **the game does not start
there without it**. `npm run preview` serves it too, but that build does not request it. See
[Earth assets](docs/earth-assets.md).

`npm install` also activates the Husky Git hooks. Before a commit,
`lint-staged` checks and formats the staged files, then `npm run lint` checks
the whole project. If a check fails, the commit stops; fix the problem and try
again. Before a push, `npm test` and `npm run typecheck` run; if a check fails,
the push stops. Both hooks print a `pre-commit:` or `pre-push:` line before
each step, so you can see which check is running or failed.

For the complete guide, see [Git hooks and Husky](docs/HUSKY.md).

Commits are only allowed on branches named `feature/<name>` or
`bugfix/<name>`, with a non-empty name. `main`, `develop` and a detached HEAD
are blocked. Commitlint checks the commit message against the Conventional
Commits rules, for example `feat: new feature` or `fix(api): bug fix`. The
check also applies to automatic merge and revert messages.

After a branch switch, the Graphify hook automatically runs
`graphify update . --force`; checking out individual files does not trigger
it. If it fails, the branch switch has already happened: check the Graphify
installation and your PATH, then run the command again.

These local checks can be bypassed, so server-side checks are also needed to
protect the remote repository.

## Branching

Do not commit directly to the `main` and `develop` branches. Use a branch named
`feature/<name>` or `bugfix/<name>` for development; the prefix must be
followed by a non-empty name. For example: `feature/user-authentication`,
`bugfix/PROJ-456-validation`.

`npm install` installs the Husky hooks. Before a commit, the `pre-commit` hook
checks the branch name and, on a valid branch, runs the existing `lint-staged`
check. Committing in a detached HEAD state is also blocked. The hook is a local
safeguard that can be bypassed, so on its own it does not replace server-side
branch protection.

## Releases

The version is set manually; it is not affected by the commit types. The
release workflow only accepts tags in the `vX.Y.Z` format that match the
version in `package.json`.

1. In a change targeting the `develop` branch, set the desired version in
   `package.json`, then run `npm install --package-lock-only` to sync the
   lockfile. Commit the change and merge it into `develop`.
2. After the checks pass, merge the `develop` → `main` PR.
3. Update your local `main` branch and create a tag matching the version on the
   commit to release. Example for version `1.2.3`:

   ```bash
   git switch main
   git pull --ff-only origin main
   git tag v1.2.3
   git push origin v1.2.3
   ```

4. Check the result of the Release workflow in GitHub Actions, then check on
   the GitHub Releases page that the generated release notes and the
   downloadable `dist.zip` file are present.

After `npm ci`, the workflow tests and builds the tag, and publishes the release
only if that succeeds. The release does not trigger a separate Cloudflare
deployment.

## Graphify on branch switch

The Husky post-checkout hook activated by `npm install` automatically runs
`graphify update . --force` after every branch switch. This happens with
`git checkout` and `git switch`, when creating a new branch, and between
branches pointing to the same commit; checking out individual files does not
trigger an update. `--force` allows saving a smaller graph when sources were
deleted.

The Graphify command must also be available in the hook's environment. The
update processes the code in the local working directory using its AST and
creates the code graph if needed; re-processing documents and images
semantically requires a separate Graphify update. The hook reports the start,
success and failure. If it fails, the branch switch has already happened:
check the Graphify installation, your PATH and the error message, then after
fixing it run `graphify update . --force`.

## Commit messages

`npm install` automatically activates the Husky hooks. When you commit,
Commitlint checks the message against
[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/);
if it fails, the commit is not created and the checker shows the reason. The
existing pre-commit and pre-push checks keep working.

Commitlint skips merge commit messages generated by GitHub. The titles of PRs
opened from feature branches to `develop` are checked by the `PR title`
workflow; with squash merge, this title becomes the commit message. In the
`develop` ruleset, the `PR title` check must be set as a required status check
so a PR with an invalid title cannot be merged. In the `main` ruleset, the
`checks` CI job and the `check-source-branch` job of the Protect main workflow
must be required; the PR title workflow does not run for `develop` → `main`
PRs.

Header format: `<type>(<optional scope>): <description>`. The scope is
optional; the description must not be empty. Allowed types:

- `feat`: new feature; `fix`: bug fix
- `refactor`: refactoring; `docs`: documentation; `style`: formatting
- `test`: tests; `chore`: maintenance; `perf`: performance
- `ci`: CI/CD; `build`: build; `revert`: revert

For a breaking change, put `!` after the type or scope, or use
`BREAKING CHANGE: description` in the footer of a multi-line message. The
conventional Commitlint configuration also checks further header and
formatting rules.

Valid examples:

```text
feat(auth): implement login functionality
fix(api): handle invalid response
chore: configure husky and commitlint
feat(api)!: update response structure
```

Invalid examples: `bugfix`, `updated code`, `feature: add login`, `fix:`.
