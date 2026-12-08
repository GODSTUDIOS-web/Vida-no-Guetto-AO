# Pipeline de Conversão GTA San Andreas (DFF / TXD / IFP -> GLB / glTF)

Os navegadores WebGL renderizam nativamente **GLB / glTF 2.0**, e não formatos binários RenderWare (`DFF`, `TXD`, `IFP`). Este pipeline converte modelos autorizados para uso direto no `GLTFLoader` do Three.js.

## Fluxo de Conversão Recomendado
1. **TXD -> PNG/WebP**: Extraia texturas difusas, alpha e normal maps com *Magic.TXD* ou script Python RenderWare.
2. **DFF + IFP -> FBX/GLB (via Blender + DragonFF)**:
   - Importe o `.dff` preservando hierarquia de **bones/esqueleto** e pesos de vértices (`skinning`).
   - Importe os clipes `.ifp` (`idle`, `walk`, `run`, `sprint`, `jump`, `fall`, `land`, `punch`, `kick`, `block`, `hit`, `talk`, `wave`, `point`, `sit`, `crouch`, `death`, `enter_vehicle`, `exit_vehicle`, `driving`) como *NLA Tracks* no Blender.
   - Vincule os materiais PBR (`Principled BSDF` com `Roughness`, `Metallic`, `Base Color`).
   - Exporte em `.glb` comprimido com **Draco / Meshopt**.
3. **Carregamento no Jogo**:
   - Coloque os `.glb` autorizados em `/public/assets/models/`.
   - O módulo `src/game/loaders/gltfPipeline.ts` carrega automaticamente modelos `.glb` e mapeia os 20 clipes de animação com fallback procedural garantido caso nenhum arquivo externo esteja presente.
