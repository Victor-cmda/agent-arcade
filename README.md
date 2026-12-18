# Agent Arcade

Monitor pixel-art em tempo real dos agentes do Claude Code (terminal **CLI** e **app desktop**).

**Instalador:** `dist/AgentArcade-Setup-1.0.0.exe` (atalhos na Área de Trabalho e no Menu Iniciar, desinstala por Configurações → Apps).
**Portátil:** `dist/AgentArcade.exe` (roda sem instalar).

## Como funciona
- Agentes vivos e status: `~/.claude/sessions/<pid>.json` (vigiado com `fs.watch` e conferido a cada 1 s).
- Ações, prompts, contexto e tokens: transcripts `~/.claude/projects/**/<sessão>.jsonl`, lidos **incrementalmente** (só os bytes novos).
- Subagentes: `.../<sessão>/subagents/*.jsonl` aparecem como mascotinhos seguindo o herói.

## Uso
| Ação | Como |
|---|---|
| Iniciar agente numa área | `▶ NOVO AGENTE` (pasta + prompt + área + permissões; abre um terminal com `claude`) |
| Trazer agente já rodando | `+ ADICIONAR`, botão `⇄` na janela, ou clique na lista da área vazia |
| Ver o que o agente faz | Abas da janela: **LOG** (ação, arquivo, +/− linhas, duração, resultado), **ARQUIVOS** (editados/lidos, clique abre), **CONVERSA**, **SUBAGENTES** |
| Trocar de área | Clique na aba ou `Ctrl+1..9` |
| Nova área | `+ NOVA AREA` (duplo clique na aba renomeia) |
| Mover agente de área | Arraste da lista PARTY até a aba, ou botão direito → Mover para |
| Regra automática | Botão direito na aba → Regra automática (ex.: `AshBorne`) |
| Mover / redimensionar janela | Arraste a barra / o canto amarelo |
| Maximizar / minimizar | `▢` / `▁` ou duplo clique na barra; minimizadas vão pro dock |
| Organizar em grade | `▦ ORGANIZAR` |
| Widget flutuante | Minimize o app; feche no ✕ do widget; reabra pela bandeja |
| Bandeja | Clique abre/fecha; botão direito: widget, notificações, iniciar com o Windows, sair |

Legenda da cena: o herói vai até a estação da ferramenta (estante = ler, mesa = editar código, terminal = comandos, globo = web, portal = subagentes, quadro = plano, caldeirão = MCP) · balão = ferramenta atual · `Zzz` na cama = ocioso ·
`!` = status especial · moeda `+10` = nova ação · `-1 HP` = erro de ferramenta · `GAME CLEAR` = sessão encerrada ·
placa `?` laranja = provavelmente esperando sua aprovação (modos padrão e "aceitar edições"; no modo auto não aparece).

### Limites, custo, conquistas e replay (1.3)
- **Barra de limites** no topo: sessão de 5 horas e semanal, com o custo de hoje. Clique para ver o detalhe: renovação, previsão no ritmo atual, de onde veio o uso, custo por dia e quanto cada sessão gastou de cada limite.
- O percentual oficial vem do cache que o próprio Claude Code grava (`~/.claude.json`). Entre uma atualização e outra, o app estima pelo consumo de tokens dos históricos.
- O custo é o **equivalente em preço de API**. Quem tem assinatura não paga esse valor; ele serve para comparar sessões.
- **🏅 Conquistas**: 17 medalhas. Toca uma fanfarra 8-bit se os sons estiverem ligados.
- **⏯ Replay**: botão na barra de cada janela, ou na tabela de limites. Reproduz a sessão passo a passo com o herói. Atalhos: espaço = play/pausa, ←/→ = passo.

## Desenvolvimento
```
npm install
npm start          # roda em modo dev
npm run dist       # gera dist/AgentArcade.exe (portátil)
npm run dist:setup # gera dist/AgentArcade-Setup-<versão>.exe (instalador)
```
Se o caminho do projeto for muito longo (> ~200 caracteres), o NSIS falha: copie o projeto para uma pasta curta antes do `npm run dist`.

`ARCADE_GPU=1` liga a aceleração por GPU (desligada por padrão: ~120 MB a menos de RAM).

## Esquadrão de subagentes (1.5)

Clique no ✦ na barra da janela de um herói (ou no botão da aba SUBAGENTES) para ver todos os subagentes dele lado a lado, ao vivo: ferramenta atual, últimas ações, modelo, tempo e custo. Clique em um deles para entrar: missão, log completo, arquivos e resultado. `Esc` volta.

## Novidades da 1.4
Mundos procedurais (12 biomas, únicos por sessão, com dia e noite), favoritos ★ e etiquetas com filtro, alerta de arquivo sensível,
tempo ocioso, widget compacto, relatório HTML do dia, tutorial de primeira execução e pergaminho de novidades. Veja o [CHANGELOG](CHANGELOG.md).

## Privacidade: telemetria zero
O Agent Arcade só **lê** arquivos que o Claude Code já grava no seu PC (`~/.claude/sessions`, `~/.claude/projects` e o cache de uso em `~/.claude.json`).
Nada é enviado para lugar nenhum. A única conexão de rede é a busca de atualizações nos Releases do GitHub, que pode ser desligada nas opções.

## Atualização automática e lançamento de versões
O app instalado procura versão nova no GitHub (`Victor-cmda/agent-arcade`) ao abrir e a cada 4 horas. Quando encontra, baixa sozinho, avisa,
instala em silêncio em 20 s (dá para adiar) e reabre já atualizado; depois mostra as novidades. A versão portátil só avisa e abre a página de download.

Para lançar uma versão:
1. Suba o número em `package.json` e escreva a seção nova no `CHANGELOG.md`.
2. `npm run release` gera em `dist/release-<versão>`: instalador (`Setup`), portátil, zip, `latest.yml` e `blockmap`.
3. `npm run release:publish` faz o mesmo e cria o Release no GitHub com esses arquivos (precisa do `gh` logado e do repositório criado).

O `latest.yml` e o `.blockmap` precisam estar no Release: são eles que o app usa para detectar e baixar a atualização.

## Licença

[MIT](LICENSE)
