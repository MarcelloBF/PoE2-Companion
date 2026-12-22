# Licença dos dados de crafting

`mods.json` (e o exemplo de teste `src/crafting/fixtures/ring.json`) vêm da
[Path of Exile 2 Wiki](https://www.poe2wiki.net/), escrita pela comunidade, e estão sob a licença
[Creative Commons Atribuição-NãoComercial-CompartilhaIgual 3.0 (CC BY-NC-SA 3.0)](https://creativecommons.org/licenses/by-nc-sa/3.0/).

- **Fonte:** API Cargo da wiki (tabelas `mods`, `mod_stats`, `mod_spawn_weights`, `items` e `versions`).
  A data da importação e o patch estão no campo `dataVersion` do arquivo.
- **Mudanças:** os dados foram filtrados, reorganizados e convertidos para JSON por
  `scripts/importMods.mts`.
- **Condições:** dar crédito, não usar comercialmente e manter esta mesma licença em versões
  modificadas destes dados.

Os textos dos mods e os nomes do jogo pertencem à Grinding Gear Games.
