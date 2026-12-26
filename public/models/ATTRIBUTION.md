# Honda ECU Lab — bundled 3D car models

These `.glb` files ship with the app so the garage, dyno and drag strip can draw
real cars offline. Credit the authors below. CC BY 4.0 requires the author, a
link to the licence (https://creativecommons.org/licenses/by/4.0/), and a note
of changes. CC BY-NC 4.0 and CC BY-NC-SA 4.0 add a NonCommercial limit; SA also
requires modified versions to carry the same licence. MIT requires keeping the
copyright and permission notice.

| File | Used for | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- | --- |
| `jazz-ge8-fit-sport.glb` | `l13z1-jazz` | Sketchfab "2009 Honda Fit Sport": https://sketchfab.com/3d-models/2009-honda-fit-sport-c06f564420a242f4a863aac68a7c1be3 | Ddiaz Design (https://sketchfab.com/ddiaz-design) | CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/) | Textures resized to max 1024 px and converted to WebP; dedup/prune/weld; meshopt + quantization |
| `dc5-integra-type-r-jdm.glb` | `k20a-dc5`, `k20a-turbo` | Sketchfab "2001 Honda Integra Type-R (DC5)": https://sketchfab.com/3d-models/2001-honda-integra-type-r-dc5-0fea873aaf694d1b98c308b0becd51ce | Ddiaz Design (https://sketchfab.com/ddiaz-design) | CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/) | Packed glTF into one GLB; textures to WebP; dedup/prune/weld; meshopt + quantization |
| `dc2-integra-type-r-1995.glb` | `b18c-dc2`, `b18c-turbo` | Sketchfab "Honda Integra (DC2) Type-R 1995": https://sketchfab.com/3d-models/honda-integra-dc2-type-r-1995-554e0b342697492391c71d4b882b61fc | Lexyc16 (https://sketchfab.com/Lexyc16) | CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/) | Textures to WebP; dedup/prune/weld; meshopt + quantization |
| `integra-db8-4door-updated.glb` | `b18c-db8` | Sketchfab "Honda Integra Type-R DB8 [Updated]": https://sketchfab.com/3d-models/honda-integra-type-r-db8-updated-c592bf582a1b430daaef753418fab22f | Lexyc16 (https://sketchfab.com/Lexyc16) | CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/) | Textures to WebP; dedup/prune/weld; meshopt + quantization. The bundled mesh is the DB8 4-door Type R body; the garage preset is the B18C1 GSR in that shell |
| `s2000-pandem-widebody.glb` | `f20c-s2000` | Sketchfab "2018 Honda S2000 Pandem Widebody Kit": https://sketchfab.com/3d-models/2018-honda-s2000-pandem-widebody-kit-af667ff977224cedaa4961571babe6fd | Ddiaz Design (https://sketchfab.com/ddiaz-design) | CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/) | Textures to WebP; dedup/prune/weld; meshopt + quantization. This is a Pandem widebody S2000, not a stock AP1 |
| `accord-euror-cl7.glb` | `h22a-euror`, `h22a-turbo` | Sketchfab "Honda Accord Euro R": https://sketchfab.com/3d-models/honda-accord-euro-r-faab251f15c44d73ba81d2ba1ec9faa9 — Objaverse mirror | 335188 | CC BY 4.0 | Removed SketchUp edge-line primitives; meshopt compression |
| `alt-civic-eg6-hatch.glb` | `h22a-eg6`, and `d16a9-ed9` until an EF Civic mesh is supplied | Sketchfab "1991 Honda Civic EG6": https://sketchfab.com/3d-models/f81da34570b145deb463fa091604d251 — distributed by pedrosoandre/carros | rifdanzz | CC BY 4.0 | None. The EG6 H2B preset uses this hatch. The ED9 CR-X preset shares it as a fallback; it is an EG6 Civic, not a CR-X |

The ED9 preset is a CR-X. No cleanly licensed CR-X model was available to bundle,
so the EG6 hatch stands in for that slot and is labelled as such. The EG6 H2B
preset is the proper home for this mesh.

The five William Sketchfab downloads above are NonCommercial. They are credited
here for this personal ECU Lab build; a paid store release would need the
authors' permission.
