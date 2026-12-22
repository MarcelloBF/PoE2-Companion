# PoE2 Companion

App desktop (Windows) de apoio para **Path of Exile 2**: price check com overlay,
tradutor/explicador de itens em português, acompanhamento de build, agente de upgrade,
farm de Divines e assistente de crafting.

> Projeto pessoal e de portfólio. Não é afiliado à Grinding Gear Games nem ao poe.ninja.

![Price check de um anel raro, com os filtros abertos](docs/screenshots/price-check-raro.jpg)

## Status

| Fase | Conteúdo                                              | Status    |
| ---- | ----------------------------------------------------- | --------- |
| 1    | Price check + tradutor de itens                       | ✅ pronta |
| 2    | Build (importar PoB, painel de status, "o que falta") | ✅ pronta |
| 2b   | Path of Building headless                             | ✅ pronta |
| 3    | Agente de upgrade                                     | ✅ pronta |
| 4    | Farm de Divines                                       | ✅ pronta |
| 5    | Assistente de crafting                                | ✅ pronta |
| 6    | Extras (conversor, histórico, loot, wishlist, CSV)    | ✅ pronta |

## Regras que o app segue (Termos da GGG)

- **Nunca automatiza o jogo.** A única ação enviada ao jogo é a cópia do item
  (Ctrl+C ou Ctrl+Alt+C), uma vez por acionamento do atalho. Não lê memória, não
  injeta nada, não compra, não manda mensagem, não negocia.
- Os botões só **abrem o site de trade** ou **copiam a mensagem de compra**; quem
  cola e envia no jogo é você.
- Respeita os limites da API de trade (headers `X-Rate-Limit-*`) e mostra quando
  precisa esperar. Cada price check faz no máximo 1 busca + 1 consulta de anúncios.
- Preços do poe.ninja ficam em cache por no mínimo 15 minutos (padrão 20), com ETag.
- Nunca pede senha. A liga vem da lista do poe.ninja, não do código.

## Instalador (Windows)

```powershell
npm run dist
```

Gera `dist/PoE2-Companion-Instalador-<versão>.exe` (configuração em `electron-builder.yml`). Quem
instala não precisa de Node nem de nada deste repositório.

- Instala só para o usuário atual (não pede administrador), com atalho na área de trabalho e no menu
  Iniciar.
- O instalador **não é assinado**: o Windows pode mostrar "O Windows protegeu o computador". Um
  certificado de assinatura é pago.
- Builds, histórico e configurações ficam em `%APPDATA%\poe2-companion`, a mesma pasta usada por
  `npm run dev`. Desinstalar não apaga essa pasta. Por isso só um dos dois abre por vez.
- Não há atualização automática. Para lançar outra versão, aumente `version` no `package.json`, gere de
  novo e instale por cima.

## Instalação (desenvolvimento)

Requisitos: Windows 10/11, [Node.js](https://nodejs.org) 22 ou mais novo, Git.

```powershell
winget install OpenJS.NodeJS.LTS
git clone <este repositório>
cd POE2
npm install
npm run dev
```

O `npm install` também baixa o executável do Electron (script `postinstall`).

## Como usar

1. Abra o app (`npm run dev`).
2. Na primeira vez, um passo a passo pede a liga, o atalho e um contato (opcional; a GGG
   pede que apps se identifiquem, e ele vai só no cabeçalho `User-Agent` das requisições).
   Depois disso o app abre na tela **Início**: atalho, último preço, sessão de farm,
   personagem e dicas do que falta configurar. Para trocar o atalho: **Configurações →
   Mudar** e aperte a combinação (vale na hora). As Configurações salvam sozinhas: o
   básico (liga, atalhos, contato) fica à vista e o resto em **Avançado**.
3. No jogo (modo **Janela** ou **Janela sem bordas**), passe o mouse sobre um item
   e aperte **Ctrl+D**. O overlay abre perto do cursor com:
   - o item com cada mod **em português** e uma explicação curta (mods sem
     tradução aparecem em inglês, marcados "sem tradução");
   - prefixo/sufixo e tier de cada mod (na cópia avançada);
   - o preço em **Exalted e Divine**.
4. **Esc** ou clicar fora fecha o overlay.

Sem o jogo aberto, dá para testar colando o texto de um item na aba **Price Check**.

![Price check de currency](docs/screenshots/price-check-currency.jpg)

### Builds (aba "Personagem" → Minhas builds)

1. Escolha se é a **build de referência** (a que você quer seguir) ou **meu personagem**.
2. Cole o **código do Path of Building** ou um **link do pobb.in**, ou escolha um arquivo
   (`.build` do Build Planner do jogo, `.txt` com o código, `.xml`).
   Os arquivos da pasta do Build Planner do jogo aparecem listados para importar com um clique.
3. O app mostra:
   - **Painel de status**: vida, escudo, resistências, atributos, DPS… do seu personagem
     contra a meta (cap de 75% nas resistências; valor da referência nos demais).
     Esses números são os que o **próprio Path of Building calculou** e salvou no código.
   - **O que falta**, do mais grave para o menos: resistências abaixo do cap, atributos
     abaixo do exigido, vida/escudo bem abaixo da referência, slots vazios, mods da
     referência faltando em cada item e gemas (nível e suportes).
     Comparações item a item levam o selo **"estimativa aproximada"**: são somas dos
     valores escritos nos itens, sem árvore nem multiplicadores.
   - Em cada item: **"Quanto custa um item como o da referência?"**. Únicos usam o
     poe.ninja; raros fazem **1 busca** no trade com os mods da referência (só quando
     você clica).
   - **Perfil de valor**: o peso de cada mod para a build, gerado a partir dos itens da
     referência e editável. Usado pelo agente de upgrade (Personagem → O que melhorar).

Como conseguir o código de cada lugar:

| Fonte                 | Como                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Seu personagem        | No Path of Building 2: Import/Export → importar da sua conta → copiar o código                                                        |
| poe.ninja             | Botão de copiar o código PoB na página do personagem (o app não acessa a parte de builds do poe.ninja, que é proibida para terceiros) |
| Mobalytics / Maxroll  | Exportação para Path of Building no guia (o app não lê essas páginas)                                                                 |
| pobb.in               | Cole o link                                                                                                                           |
| Build Planner do jogo | Arquivos `.build` em `Documentos\My Games\Path of Exile 2\BuildPlanner`                                                               |

Arquivos do Build Planner trazem só skills, passivas, ascendência e um texto livre por
slot (formato oficial em pathofexile.com/developer/docs/game#buildplanner). Não têm os
mods dos itens nem stats calculados; por isso o painel de status precisa do código PoB.

### Path of Building 2 dentro do app (opcional)

Se você tem o **Path of Building 2** instalado, o app usa ele em segundo plano (sem abrir
janela) para:

- **Recalcular** os stats das builds importadas;
- **Testar um item no seu personagem**: cole o texto do item (Ctrl+C no jogo ou no trade),
  escolha o slot e veja antes → depois de DPS, vida, escudo, resistências etc.
  Leva ~0,1 s por item depois que o PoB está aberto.

Esses números levam o selo **"Calculado pelo Path of Building"**.

Configuração: **Configurações → Avançado → Path of Building 2**. Vazio = detectar
automaticamente (`%APPDATA%\Path of Building Community (PoE2)` e outros lugares comuns).
O botão **Testar** inicia o PoB e mostra se deu certo.

Como funciona por dentro: o PoB2 é escrito em Lua e roda num LuaJIT modificado que fica no
`lua51.dll` da pasta dele (um LuaJIT comum não roda o PoB2, porque ele usa sintaxe extra
como `x += 1`). O app carrega esse `lua51.dll` com a biblioteca **koffi** num processo
separado (`utilityProcess`), com o diretório na pasta do PoB, e usa o `HeadlessWrapper.lua`
oficial. Esse arquivo e o `_SimpleGraphic.def.lua` não vêm na instalação do PoB: o app
baixa os dois do repositório oficial, **da mesma versão do seu PoB**, e guarda em cache.
O app não altera nada na pasta do PoB (as configurações do PoB só são gravadas quando ele
é fechado pela própria interface dele).

Sem o PoB configurado, tudo continua funcionando com os stats do código e as estimativas.

### Painel no jogo (atalho **Ctrl+Shift+B**)

Abre e fecha um painel por cima do jogo (modo **Janela** ou **Janela sem bordas**), com 3 abas:

- **Build**: o que falta em relação à build de referência (resistências, itens, mods), com o
  botão de preço por slot;
- **Craft**: o último "Melhor jeito de craftar" calculado em Crafting → Modo simples, com
  caixinhas para marcar cada passo enquanto você crafta;
- **Árvore**: a árvore de passivas, compacta.

O painel não fecha ao clicar no jogo (para seguir o passo a passo); fecha com o mesmo atalho,
com Esc ou no ×. Dá para arrastar pela barra de cima e redimensionar. O atalho só abre uma
janela do app: **não aperta nada no jogo**. Troque o atalho em Configurações.

### Árvore de passivas (aba "Personagem" → Árvore)

Desenha a árvore com os nós do seu personagem e da build de referência:

- **azul** = os dois têm; **dourado** = falta pegar (só a referência tem); **vermelho** = só você
  tem (candidato a respec). Dá para esconder dourado/vermelho na legenda;
- arrastar move, rodinha dá zoom, passar o mouse mostra o nome e os efeitos do nó;
- busca por nome ou efeito ("life", "Giantslayer") e lista lateral dos notables/keystones que
  faltam, com clique para ir até o nó.

A árvore vem do arquivo `TreeData/<versão>/tree.json` do **Path of Building 2 instalado**
(arquivo local, sem scraping), na versão usada pela build. Os nós pegos vêm do código do PoB
importado. Se o PoB não estiver instalado, a tela explica como configurar.

### Agente de upgrade (aba "Personagem" → O que melhorar)

Você diz o que precisa e o agente acha o item **mais barato** que resolve isso sem
estragar o resto da build. Precisa do seu personagem importado (código do PoB) na aba
Builds; a build de referência dá o perfil de valor.

1. **Necessidade.** O app detecta no painel de status (resistência abaixo de 75%,
   atributo abaixo do exigido, defesa principal abaixo da referência) ou você escolhe
   na lista: resistências, vida, escudo de energia, armadura, evasão, atributos,
   velocidade de movimento, nível de gemas ou "mais dano". Orçamento máximo opcional
   (Exalted ou Divine).
2. **Slot.** Para cada slot onde a necessidade aparece como mod, o app calcula o
   **custo de troca**: o que você perderia ao tirar o item atual, pelos pesos do perfil
   de valor. Mods que, se tirados, deixam uma resistência abaixo do cap ou um atributo
   abaixo do exigido também contam. Slots vazios custam 0; itens únicos vão por último.
   A tela explica cada um ("trocar o Anel 2 perde só +40 de mana máxima").
3. **Busca no trade.** Filtros: o que falta + o que o item atual já dá (filtro _pseudo_
   de total, que soma "todas as elementais" e mods duplos), os mods importantes do item
   atual com mínimo de 90% (configurável), nível exigido até o seu, categoria do slot e
   orçamento. "Mais dano" usa soma ponderada com os pesos do perfil. Ordem: mais barato
   primeiro.
4. **Sem resultado:** relaxa em etapas (mínimos dos mods mantidos para 70%, depois tira
   o mod menos importante, depois tenta o próximo slot) e avisa o que relaxou. Nunca passa
   do **limite de buscas por pedido** (padrão 3, em Configurações → Avançado).
5. **Resultado:** os 5 mais baratos, com preço em Exalted e Divine, mods em português, o
   que você ganha (verde) e perde (vermelho), e como fica o painel de status:
   **"Calculado pelo Path of Building"** se o PoB estiver configurado, senão
   **"estimativa aproximada"** (soma só os mods planos). Botões para abrir a busca no
   site de trade e copiar a mensagem de compra. **O app não compra nem envia nada.**
   Cada pedido fica no histórico.

Os atributos exigidos não entram no filtro do trade: testado na API real, um máximo de
Força/Inteligência descarta todos os itens **sem** esse requisito (anéis, por exemplo:
10.000 → 0 resultados). O agente confere os atributos de cada anúncio depois e avisa se
ignorou algum.

### Farm de Divines (aba "Farm")

Quatro sub-abas:

- **Sessão.** Escolha a estratégia e o personagem e clique em "Iniciar sessão". O
  cronômetro tem pausa. Registre gastos com "+1 mapa" (soma os itens de custo da
  estratégia e conta 1 mapa) ou "+1 <item>". O loot entra de dois jeitos:
  - no jogo, com o mouse sobre o item, aperte **Ctrl+Shift+D** (configurável): o app faz o
    mesmo price check do Ctrl+D e soma o valor ao loot. Pilhas de currency usam a
    quantidade da pilha. O overlay confirma "Somado ao loot…";
  - pela entrada manual (nome + quantidade; sem preço, busca no poe.ninja pelo nome).

  Cada registro guarda o preço **do momento** (fica congelado). Ao finalizar, ficam
  salvos no SQLite: loot, gastos, lucro líquido, Divine/hora, mapas, lucro por mapa e
  top 5 drops.

- **Estratégias.** Cartões com o custo por mapa nos preços de agora e o retorno real das
  suas sessões. Tela para criar/editar. Tudo fica em `farm/strategies.json` na pasta de
  dados do app (dá para abrir pelo botão). Se o arquivo estiver com erro de JSON, o app
  recusa salvar por cima dele em vez de apagar o que você escreveu. Começa com 2 exemplos marcados
  "exemplo — edite para a liga atual". O app não inventa estratégia nem valor esperado.
  Item sem preço no poe.ninja (waystones, por exemplo) aceita um preço manual em Exalted.
- **Ideias do mercado.** Para cada mecânica, com os preços de hoje do poe.ninja: o que
  vale dropar, o que custa para rodar (Breachstone, Simulacrum, Logbook, chaves, Tablets…),
  a tendência da semana e o seu retorno real, se houver sessões. "Criar estratégia com isso"
  abre o editor já preenchido (waystone + os itens de entrada que você marcou + os 5 drops
  mais valiosos); só vira estratégia quando você salva. Mostra o que está valendo, não
  quanto dropa por mapa: isso só as suas sessões mostram. O que conta como "custo para
  rodar" é a lista `entryNames` de cada mecânica no `mechanics.json`.
- **Mercado.** Itens mais valiosos por categoria, em alta/em queda (7 dias), mecânicas
  que estão pagando (soma dos 5 itens mais caros e variação média ponderada pelo volume).
  O mapeamento item → mecânica fica em `farm/mechanics.json` (editável). Itens pouco
  negociados (único com menos de 10 anúncios, currency com menos de 1 Divine de volume)
  ficam fora do em alta/em queda, porque a variação deles é ruído.
- **Ranking.** Divine/hora médio por estratégia, personagem ou liga, com o número de
  sessões e aviso quando há menos de 3.

Na sub-aba Mercado há também os **avisos do Currency Exchange**: conversões fora da média
de 7 dias e pares em que a taxa mais negociada difere do valor cruzado pelos preços em
Divine. O cálculo aparece junto. **É estimativa e só aviso: o app nunca troca nada**.

### Crafting (aba "Crafting")

**O app só calcula: quem usa a currency no jogo é você.**

- **Modo simples (padrão).** Escolha a base e os mods que quer; o botão **Calcular** simula
  todos os caminhos e mostra só o melhor: custo esperado, chance de dar certo e o passo a passo.
  O **Modo detalhado** mostra o próximo passo, todos os caminhos e os números completos.
- **Craftar.** Item vindo do atalho de price check, da área de transferência, da build de
  referência (copia os mods do slot como objetivo) ou escolhido à mão (base, item level,
  raridade). Objetivo = mods com tier mínimo, obrigatórios ou "bom ter" (★ = mod do perfil da build).
  - _Próximo passo_: para cada currency/omen/essência que serve agora, chance de acerto, de
    vir no tier, de "estragar", tentativas (1/p) e custo esperado pelo poe.ninja, com a conta.
  - _Caminhos_: Transmute→Aug→Regal→Exalt, com Omen de lado, Essência + Exalt, Alchemy + Exalt,
    Alchemy + Chaos. Checklist e simulação Monte Carlo (10.000+ execuções num worker thread):
    sucesso, média, mediana, P90, histograma, bases gastas.
- **Mods possíveis** (antes "Pool de mods"). Prefixos e sufixos da base com tier, nível, peso e chance; motivo de cada
  bloqueio (grupo, lado cheio, item level, Greater/Perfect, omen). Clique no peso para corrigir.
- **O que craftar?** Por slot do personagem, os mods do perfil que existem na base, o melhor
  caminho e o ganho por Divine. O ganho é **estimativa aproximada** (peso × qualidade do tier),
  não Path of Building.
- **Diário.** O que você gastou de verdade x o esperado, com dica para ajustar os pesos.

**Sobre os números (regra 8):** a poe2wiki (API Cargo) só diz se um mod _pode_ aparecer
(peso 0/1). Por isso o peso padrão é igual para todos e toda porcentagem leva o selo
"estimativa · poe2wiki.net · patch". Arquivos em `%APPDATA%\poe2-companion\crafting\`:
`mods-overrides.json` (seus pesos, nunca apagados), `currency-rules.json` (regras editáveis)
e `mods.json` (se você clicar em "Atualizar da poe2wiki"). Para regerar o arquivo embutido:
`node scripts/importMods.mts`.

### Mercado (aba "Preço" → Mercado)

![Mercado: cotações e itens mais negociados](docs/screenshots/mercado.jpg)

- **Cotações** das currencies principais com a imagem de cada uma: quanto vale em Exalted,
  quantas compram 1 Divine e a variação em 7 dias (ex.: 1 Divine = 304 Exalted). O card
  "Mercado agora" do Início mostra as principais.
- **Mais negociados**: itens com maior volume no exchange do poe.ninja (valor total trocado,
  em Divine), com imagem, preço em Exalted/Divine e variação em 7 dias. Filtro por categoria
  (15 maiores de cada) e busca por nome. É o volume informado pelo poe.ninja, não a contagem
  exata de compras; únicos ficam de fora porque o poe.ninja não informa volume deles.
- Usa o mesmo cache do poe.ninja (15+ min); o botão Atualizar não força requisição nova.
- Também aparece na aba **Mercado** do painel no jogo.

### Quando o price check falha

- Falhas ficam salvas em `%APPDATA%\poe2-companion\price-check-errors.log` (últimas 50, com
  o texto do item), só no seu PC, para dar para ver o que aconteceu.
- O app espera até 1,2 s o jogo copiar o item (sem apertar Ctrl+C de novo).
- Como a cópia é enviada (igual ao Exiled Exchange): o app **não aperta nem solta** as teclas que
  você já está segurando e que a cópia usa (ex.: o Alt do Alt+E); só aperta as que faltam e solta
  as que atrapalham (ex.: o Shift do Ctrl+Shift+D). As teclas ficam seguradas alguns ms.
- Atalho com Alt pode falhar (no PoE2, Alt é o "Inspect"): Configurações avisa e oferece Ctrl+D.
- O log de falhas grava a janela que estava na frente e o que havia no clipboard.
- Se o trade recusar a busca (HTTP 400), o app mostra o erro e não gasta outra busca.
- Apertar o atalho durante uma busca só traz o overlay de volta (não copia de novo).
- O overlay abre **sem tirar o foco do jogo** (senão o próximo Ctrl+C ia para o overlay) e fecha
  com Esc (o app segura o Esc só enquanto o overlay está aberto), quando o mouse se afasta ou
  no próximo atalho.

### Limite de buscas do trade

- A GGG deixa cerca de 30 buscas a cada 5 min por IP (o app usa no máximo 29). Cada item usa
  **1 busca** + 1 fetch (o fetch tem limite separado); cada clique em "Mais exato" ou "Mais aberto" usa mais 1.
- A contagem fica salva em `%APPDATA%\poe2-companion\trade-limit.json`, então reiniciar o app não
  faz ele "achar" que tudo foi agora.
- No price check, espera curta (até 10 s) acontece normalmente; espera longa vira um aviso na hora
  ("libera em 3 min 20 s"), sem travar o app.
- O mesmo item consultado de novo em até 10 min mostra o resultado guardado (não gasta busca).
- O resultado mostra quantas buscas sobram.

### Comandos de chat (Configurações)

- Uma tecla digita **um** comando no chat do jogo e aperta Enter (ex.: F5 → `/hideout`,
  F6 → `/exit`). Até 12 binds, editáveis em Configurações.
- Só dispara com o jogo na frente (o app confere o título da janela em foco com um PowerShell
  que fica aberto em segundo plano; não lê nada do jogo). Fora do jogo a tecla não faz nada.
- Limites: uma tecla = um comando, sem sequência nem repetição; o comando precisa começar com
  `/`; whisper (`@`), canais (`#`, `$`, `%`, `&`) e comandos que falam com outros
  jogadores (`/invite`, `/kick`, `/tradewith`, `/w`, `/r`...) são bloqueados.

- Como digita: Enter → Ctrl+V (o comando vai pelo clipboard, que é restaurado depois) → Enter.

### Ícone

Desenho próprio (orbe com estrela, inspirado na Exalted, sem usar a arte da GGG). O original
é `resources/icon.svg`; `icon.png` (512 px) e `icon.ico` (16 a 256 px) foram gerados a
partir dele e são usados na janela principal, no painel e na barra de tarefas.

### Weapon sets

- Lidos do código do PoB: as armas de cada set (`Weapon 1/2` e `Weapon 1/2 Swap`) e os pontos
  de passiva pegos só num set (`<WeaponSet1/2/3 nodes>`; o 3º vem de efeitos como o do Master at Arms).
- Aparecem em Personagem → Minhas builds, embaixo da árvore e na aba Build do painel no jogo.
- Na árvore, cada nó de weapon set ganha um anel da cor do set (1 ciano, 2 roxo, 3 rosa), e o
  tooltip avisa "Só no weapon set N".

### Extras (Fase 6)

Ficam dentro das abas: **Preço** → Histórico, Conversor e Wishlist; **Farm** → Vale pegar do
chão; o botão **Exportar planilha (CSV)** fica nas sessões finalizadas do Farm e no Diário de craft.

- **Conversor.** Quanto vale uma currency em outra (ex.: 1 Divine = N Exalted), pela cotação
  do poe.ninja da liga escolhida.
- **Histórico de preços.** Todo price check feito pelo atalho fica salvo. Por item: consultas,
  último preço, mínimo e máximo, variação e cada consulta (clique na linha).
- **Vale pegar do chão.** Itens da liga que valem pelo menos X Exalted _e_ têm mercado
  (volume ou anúncios suficientes). O botão "Copiar trecho de filtro" gera linhas `Show /
BaseType` para você colar no seu filtro de loot, se quiser. O app não altera o filtro.
- **Wishlist.** Salve uma busca (nome do único, base ou a busca completa do último price check)
  e um preço máximo. O app **só busca quando você clica** em "Verificar". "Verificar todos" faz
  no máximo o número de buscas definido em Configurações. Ele avisa quais anúncios estão
  abaixo do seu preço. A mensagem para o vendedor só é copiada, nunca enviada.
- **Exportar CSV.** Sessões de farm e diário de craft, em `.csv` que abre direto no Excel em
  português (`;` e vírgula decimal).

### De onde vem cada preço

| Item                                          | Fonte                                                           | O que aparece                                                                           |
| --------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Currency, fragmentos, runas, essences, omens… | poe.ninja (Currency Exchange)                                   | valor unitário, valor da pilha, variação de 7 dias                                      |
| Únicos                                        | poe.ninja (item overview)                                       | preço médio e nº de anúncios. Se não achar, busca no trade                              |
| Raros                                         | Trade oficial, busca pelos mods                                 | mais barato, mediana dos 10 primeiros, total de anúncios, filtros usados, link da busca |
| Gemas, waystones, normais                     | Trade oficial, busca por tipo (nível da gema, tier do waystone) | idem                                                                                    |

Na busca de raros:

- resistências viram filtros de **total** (pseudo), então "+30% fogo" e
  "+15% todas + 15% fogo" contam igual;
- mods de runa ficam de fora (runas são trocáveis);
- o item não precisa ter **todos** os mods (grupo "count" do trade);
- é **1 busca por item**, no nível do meio. Os botões do resultado trocam de nível:

| Nível       | Valores           | Mods exigidos                        | Base (arma/armadura)      |
| ----------- | ----------------- | ------------------------------------ | ------------------------- |
| Mais exato  | ≥ 85% (ajustável) | todos (arma/armadura: pode faltar 1) | a mesma                   |
| **Normal**  | ≥ 80%             | pode faltar 1 (se tiver 4 ou mais)   | qualquer uma da categoria |
| Mais aberto | ≥ 60%             | ~60%                                 | qualquer uma da categoria |

**Escolher filtros** (botão no resultado, no app e no jogo): marque, desmarque e ajuste cada mod
com − e + (no app também dá para digitar) e clique em buscar. Tudo que estiver marcado é
obrigatório. Além dos mods, dá para exigir: mesma base, item level, qualidade, soquetes,
corrompido ou não, DPS (total, físico, elemental) em armas e armadura, evasão, escudo de energia,
bloqueio e espírito. Esses extras vêm desmarcados. Cada clique em buscar usa 1 busca; repetir os
mesmos filtros em até 10 minutos não usa nenhuma.

Abrir ou apertar a busca, ou escolher filtros, atualiza a mesma linha do histórico. O valor somado ao loot do farm
continua sendo o da busca normal.

## Testes

```powershell
npm test
```

Roda os testes em modo watch (parser, cache, rate limiter, busca, conversão de
currency, tradutor, importação de builds e comparação). Não acessa a internet.

```powershell
$env:LIVE=1; npx vitest run src/services/priceCheck.live.test.ts
```

Teste de ponta a ponta com as **APIs reais** (poucas requisições). O mesmo vale para
`src/extras/extras.live.test.ts` (conversor, lista do chão e 1 busca da wishlist).

```powershell
$env:POB_DIR="$env:APPDATA\Path of Building Community (PoE2)"; npx vitest run src/pob/runtime.live.test.ts
```

Teste real com o seu Path of Building 2: inicia, carrega uma build e simula uma troca de anel.

Também: `npm run typecheck`, `npm run lint`, `npm run build`.

## Estrutura

```
src/
  main/       processo Electron: atalho global, cópia do item, overlay, IPC
  preload/    ponte segura entre o main e a interface (window.api)
  parser/     parser do texto do item + exemplos em fixtures/
  services/   SQLite, cache, rate limiter, HTTP, poe.ninja, trade, busca, price check
  pob/        Fase 2b: localizar o PoB2, rodar o PoB headless (koffi + lua51.dll), processo separado
  upgrade/    Fase 3: necessidades, custo de troca, busca no trade, relaxamento, avaliação, histórico
  farm/       Fase 4: mercado, mecânicas, estratégias, sessões, ranking, câmbio
  crafting/   Fase 5: importador poe2wiki, pool, chances, caminhos, Monte Carlo, diário, recomendador
  extras/     Fase 6: conversor, histórico, lista do chão + trecho de filtro, wishlist, CSV
  build/      Fase 2: código PoB, XML do PoB2, arquivos .build, comparação, perfil de valor
  i18n/       dicionário mods-ptbr.json + tradutor
  shared/     tipos e funções usados pelos dois lados (IPC, configurações, formatação)
  ui/         interface React (janela principal e overlay)
docs/         prints
```

## Decisões técnicas

- **`node:sqlite` em vez de better-sqlite3.** O Electron 45 traz o Node 24, que já
  inclui SQLite. A API é parecida e não precisa compilar módulo nativo no Windows.
- **Lógica sem Electron.** Parser, busca, preços e tradução são TypeScript puro,
  testados direto no Node.
- **Cópia avançada (Ctrl+Alt+C) por padrão.** Traz tier, prefixo/sufixo e faixas
  dos mods. Continua sendo uma única ação no jogo. Dá para trocar para Ctrl+C.
- **Código PoB decodificado no app.** O código é o XML da build comprimido (zlib) em
  base64. O formato foi conferido no código-fonte do Path of Building 2
  (`Build.lua`, `ItemsTab.lua`, `SkillsTab.lua`, `Item.lua`). Builds ficam no SQLite.
- **Visual.** Tema em `src/ui/styles.css` (cores no bloco `@theme` e componentes base
  `panel`, `btn`, `btn-primary`, `input`, `chip`, `subtab`). Fontes Cinzel (títulos) e
  Inter (texto) vêm empacotadas pelo `@fontsource`, então funcionam sem internet. Ícones:
  `lucide-react`.
- **`uiohook-napi`** para enviar a tecla de cópia. É a mesma biblioteca usada por
  ferramentas da comunidade e vem compilada para Windows.

## Limitações conhecidas

- Os exemplos de texto de item em `src/parser/fixtures/provisional-*.txt` foram
  montados a partir do formato conhecido, não copiados do jogo. Cole itens reais lá
  para fortalecer os testes.
- O atalho é global: enquanto o app está aberto, Ctrl+D não chega a outros
  programas. Se precisar, troque o atalho nas configurações.
- O overlay não aparece por cima do jogo em tela cheia exclusiva.
- Farm: o Divine/hora depende do que você registra. Loot não checado (vendido direto ao
  NPC, por exemplo) só entra pela entrada manual.
- Farm: "+1 mapa" só soma os custos que têm preço (poe.ninja ou manual). Os outros
  aparecem em amarelo na sessão.
- Preços do trade são preços **pedidos**, não de venda confirmada. Itens com
  poucos anúncios mostram aviso.
- O dicionário de tradução começa com ~90 mods comuns. Para adicionar, edite
  `src/i18n/mods-ptbr.json` (a chave é o texto em inglês com os números trocados
  por `#`, sem o `+`).
- Os exemplos de build em `src/build/fixtures/provisional-*.xml` foram montados a partir
  do código-fonte do PoB2, não exportados do programa. Um código real seu fortalece os testes.
- O código do PoB não informa a classe das armas; a busca de preço de arma raro procura
  só pelos mods.
- O pobb.in pede em `robots.txt` que robôs não acessem `/pob/`. O app só baixa quando
  você cola um link (uma requisição, igual ao próprio Path of Building faz).
- Builds importadas antes da Fase 2b não guardaram o XML: reimporte o código para poder
  recalcular com o PoB.
- Agente de upgrade: a versão com texto livre interpretado por um LLM (opcional na
  especificação) ainda não foi feita. Armas: o código do PoB não traz a classe, então a
  busca usa a base do item atual. Nível de gemas considera amuleto, armas, elmo e luvas.
- Crafting: pesos são estimativa (pesos iguais). Desecration, Fracturing, Divine e Vaal só
  aparecem listados, sem cálculo. Mods só de essência/corrupção não são reconhecidos no item.
  Os níveis mínimos de Greater Regal, Perfect Chaos, Perfect Transmutation e Greater
  Augmentation foram inferidos pelo padrão (confira em currency-rules.json). A explicação
  opcional por LLM ainda não foi feita.
- O instalador é só para Windows 64 bits, não é assinado e não se atualiza sozinho.

## Créditos e licenças

- **Dados de crafting:** [Path of Exile 2 Wiki](https://www.poe2wiki.net/), sob
  [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/) (uso não comercial). Detalhes
  e mudanças feitas em [src/data/crafting/LICENSE.md](src/data/crafting/LICENSE.md).
- **Preços:** [poe.ninja](https://poe.ninja/) e o site oficial de trade.
- **Path of Exile 2**, nomes, textos e imagens dos itens pertencem à Grinding Gear Games. Este projeto
  não é afiliado à GGG, ao poe.ninja nem à wiki.
