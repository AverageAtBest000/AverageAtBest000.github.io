# Personal site template

Plain HTML and CSS, plus one small script for the ASCII patterns in the background. No build step. Open `index.html` in a browser to see it.

## Fill it in

Every blank has a dashed outline and `class="todo"` in the HTML. To list what's left:

    grep -rn 'class="todo' --include='*.html' .

When you fill one in, remove the `<span class="todo">` around it. The header and footer repeat on every page, so change your email in each file.

| File | What it is |
| --- | --- |
| `index.html` | Intro, projects, paintings, about, contact |
| `projects/signal-simulator.html` | Drafted from the public repo; check it |
| `projects/unix-shell.html` | Drafted from the public repo; check it |
| `projects/bumblebee-intake.html` | Blank project page; copy it for new projects |
| `projects/balancing-robot.html` | Drafted from the NeuralNetRobot repo; check it |
| `projects/fiducial-drone.html` | Drafted from the FiducialDrone schematic; check it |
| `art.html` | Painting gallery |
| `404.html` | Shown by GitHub Pages for broken links |
| `css/style.css` | All styling; colors and fonts are at the top |
| `js/ascii.js` | The ASCII patterns behind every page |

## The ASCII patterns

`js/ascii.js` draws the patterns behind every page: faded everywhere, except full strength behind the home page's header. `FAINT` sets how faded. The characters, size and timing are the constants at the top, and each pattern is one short function in `PATTERNS`. The colors are `--tone-1` to `--tone-4` in the `#ascii` rule in `css/style.css`. Visitors can pause the motion on the home page, which pauses it on the other pages too, and it starts paused for anyone who has reduced motion turned on.

## Put it online

1. Create a public repo named `AverageAtBest000.github.io`.
2. Push the contents of this folder to `main`.
3. In the repo, open Settings, then Pages, and deploy from the `main` branch.

`404.html` uses links that start at the site root, so it only works once the site is online at that address or your own domain.

Fonts are Familjen Grotesk and Source Serif 4. Their licenses are in `assets/fonts`.
