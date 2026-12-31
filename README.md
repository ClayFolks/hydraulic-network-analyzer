# Hydraulic Pipe Network & Water-Hammer Analyzer

Civil and mechanical fluid-mechanics studio with a looped municipal pipe network solved by Hardy-Cross, Darcy-Weisbach friction, pump curves and Joukowsky water-hammer surge.

**Browser app:** https://clayfolks.github.io/hydraulic-network-analyzer/

**Pro:** $4.99 one-time, lifetime license.

## Languages and tech stack

| Component | Languages & Technologies |
| --- | --- |
| Browser studio (PWA) | TypeScript, HTML5 Canvas, CSS3, JavaScript |
| Hardy-Cross & Joukowsky solver REST API | Python 3, NumPy, FastAPI (python/hydraulic_solver.py) |
| Municipal network schema | SQL / SQLite (sql/municipal_network.sql), JSON |

## Features

- Looped municipal network (reservoir, booster pump, eight nodes, eleven pipes, four loops) with animated flow direction and pressure-head or velocity heatmap.
- Hardy-Cross loop corrections with Darcy-Weisbach friction and Swamee-Jain friction factor; pipe schedule with flow, velocity, Reynolds number, f and head loss.
- Pump curve with operating point; demand multiplier, pump head, roughness and reservoir head controls.
- Joukowsky water-hammer surge: wave speed by pipe material, critical closure time, animated pressure wave between valve and reservoir, valve pressure history.

### Pro

- HDPE and concrete pipe materials.
- JSON and CSV hydraulic report export.

## Activation

Click **Unlock Pro**, paste your CF-HNA-... license key or a ClayFolks All-Access Pass key, and click **Activate**.

## Running locally and testing

```bash
python3 -m http.server 8000 --directory web

# Solver
python3 python/hydraulic_solver.py --db python/out/network.db

# FastAPI service
python3 python/hydraulic_solver.py --serve --port 8788
# GET /network?demand_scale=1&pump=true, GET /surge

# Rebuild the browser app from TypeScript
npm run build

# Tests
npm test
```

Publish the contents of the web/ directory to GitHub Pages. Do not commit the local license key files in store/.

## License

MIT - Copyright (c) 2026 ClayFolks.
