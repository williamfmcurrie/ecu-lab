# Honda ECU Lab — bundled 3D car models

These `.glb` files ship with the app so the garage, dyno and drag strip can draw
real cars offline. Credit the authors below. CC BY 4.0 requires the author, a
link to the licence (https://creativecommons.org/licenses/by/4.0/), and a note
of changes. MIT requires keeping the copyright and permission notice.

| File | Used for | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- | --- |
| `dc5-acura-rsx-2004.glb` | `k20a-dc5`, `k20a-turbo` | Sketchfab "Acura Rsx 2004": https://sketchfab.com/3d-models/39bb2574f022463eab7c91e80d1dfcd0 — Objaverse mirror | davisanand | CC BY 4.0 | Removed the second car and display plinth; meshopt + WebP texture compression |
| `dc2-integra-wheelclickers.glb` | `b18c-dc2`, `b18c-turbo` | GitHub Kirpi-Games/WheelClickers `Assets/Meshes/Integra/integra.fbx` | Kirpi Games | MIT, Copyright (c) 2022 Kirpi Games | Converted to glTF |
| `jazz-fit-gk3-2016.glb` | `l13z1-jazz` | Sketchfab "2016 Honda Fit DBA GK3": https://sketchfab.com/3d-models/1acb615324254e53a04860e786ade136 — distributed by pedrosoandre/carros | Maroi Mister Let Me Think Official 3D Studio (homicivan53) | CC BY 4.0 | None beyond the meshopt compression already in the carros copy. This is a GK3 Fit, not the GE Jazz |
| `accord-euror-cl7.glb` | `h22a-euror`, `h22a-turbo` | Sketchfab "Honda Accord Euro R": https://sketchfab.com/3d-models/honda-accord-euro-r-faab251f15c44d73ba81d2ba1ec9faa9 — Objaverse mirror | 335188 | CC BY 4.0 | Removed SketchUp edge-line primitives; meshopt compression |
| `alt-civic-eg6-hatch.glb` | `h22a-eg6`, and `d16a9-ed9` until an EF Civic mesh is supplied | Sketchfab "1991 Honda Civic EG6": https://sketchfab.com/3d-models/f81da34570b145deb463fa091604d251 — distributed by pedrosoandre/carros | rifdanzz | CC BY 4.0 | None. The EG6 H2B preset uses this hatch. The ED9 CR-X preset shares it as a fallback; it is an EG6 Civic, not a CR-X |
| `alt-integra-db8-4door.glb` | `b18c-db8` | Sketchfab "Honda Integra (DB8) Type-R": https://sketchfab.com/3d-models/none-06f0eba84e9745e9aec41a985ccac915 — distributed by pedrosoandre/carros | Myedsu | CC BY 4.0 | None. The bundled mesh is the DB8 4-door Type R body; the garage preset is the B18C1 GSR in that shell |

The ED9 preset is a CR-X. No cleanly licensed CR-X model was available to bundle,
so the EG6 hatch stands in for that slot and is labelled as such. The EG6 H2B
preset is the proper home for this mesh.
