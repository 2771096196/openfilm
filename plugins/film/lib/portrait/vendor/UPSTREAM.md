Adapted from https://github.com/ctbot000/face-beautifier at commit ca5ad40b58e2d0133de6b22282b29000d3667046 (MIT; LICENSE retained).

Kept renderer, face geometry, region masks, frequency separation, local warps and One Euro smoothing. OpenFilm changes disable untracked skin-colour fallback, add skin-local whitening/brightening, restrict glow to the face mask, increase the warp capacity for pose-guided body processing, and retain the drawing buffer for offline capture. No upstream camera UI, network model loader, telemetry or makeup controls are invoked.
