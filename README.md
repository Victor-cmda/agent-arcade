<div align="center">

<img src="docs/img/icon.png" width="112" alt="Ícone do Agent Arcade: um slime amarelo em pixel art">

# Agent Arcade

**Seus agentes do Claude Code viram heróis de pixel art, trabalhando ao vivo na sua tela.**

[![Versão](https://img.shields.io/github/v/release/Victor-cmda/agent-arcade?label=vers%C3%A3o&color=ffd23f)](https://github.com/Victor-cmda/agent-arcade/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Victor-cmda/agent-arcade/total?color=5bd16b)](https://github.com/Victor-cmda/agent-arcade/releases)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-4aa3ff)](LICENSE)

[**⬇ Baixar para Windows**](https://github.com/Victor-cmda/agent-arcade/releases/latest) · [Site](https://victor-cmda.github.io/agent-arcade/) · [Novidades](CHANGELOG.md) · [Conversar](https://github.com/Victor-cmda/agent-arcade/discussions)

![Quatro heróis trabalhando ao mesmo tempo, cada um no seu cenário](docs/img/visao-geral.gif)

</div>

Cada sessão do Claude Code, no terminal ou no app desktop, ganha um herói e um mundo só dela. Ele anda até a estante para ler, até a mesa para editar, até o terminal para rodar comandos. Você bate o olho e sabe quem está trabalhando, quem terminou e quem espera por você.

## ✦ Esquadrão: todos os subagentes ao vivo

Clique no ✦ de um herói para ver cada subagente no próprio cenário, com a ferramenta em uso, o modelo, o tempo e o custo. Clique em um deles para entrar e ver a missão, o log e o resultado.

![Tela do esquadrão com seis subagentes e a entrada em um deles](docs/img/esquadrao.gif)

## O que mais tem

| | |
|---|---|
| **📊 Limites do plano**<br>Sessão de 5 horas e semanal, com previsão e quanto cada sessão gastou.<br><br>![Painel de limites](docs/img/limites.png) | **⏯ Replay**<br>Reveja qualquer sessão passo a passo, como um filme.<br><br>![Replay de uma sessão](docs/img/replay.png) |
| **🏅 Conquistas**<br>17 medalhas com fanfarra 8-bit.<br><br>![Painel de conquistas](docs/img/conquistas.png) | **🪟 Widget flutuante**<br>Fica por cima de tudo quando você minimiza. Bom para acompanhar durante uma reunião.<br><br>![Widget flutuante](docs/img/widget.gif) |

- **Avisos** quando um agente termina, trava, erra várias vezes, pede aprovação ou mexe em arquivo sensível.
- **12 biomas procedurais**, com dia e noite: cada sessão tem um mundo único.
- **Áreas de trabalho**, favoritos, etiquetas e janelas que você move e redimensiona.
- **Telemetria zero**: só lê arquivos que o Claude Code já grava no seu PC.
- **Atualização automática** pelo GitHub.

## ⬇ Instalar

| Arquivo em [Releases](https://github.com/Victor-cmda/agent-arcade/releases/latest) | Para quem |
|---|---|
| `AgentArcade-Setup-<versão>.exe` | Recomendado. Cria atalhos e se atualiza sozinho. |
| `AgentArcade-<versão>-portable.exe` | Roda sem instalar. Só avisa quando há versão nova. |
| `AgentArcade-<versão>-win-x64.zip` | Para descompactar onde quiser. |

Ou pelo [Scoop](https://scoop.sh):

```powershell
scoop bucket add agent-arcade https://github.com/Victor-cmda/agent-arcade
scoop install agent-arcade/agent-arcade
```

Precisa de Windows 10 ou 11 (64 bits) e do [Claude Code](https://code.claude.com/docs). O instalador ainda não tem assinatura digital, então o Windows pode mostrar um aviso: clique em **Mais informações** e em **Executar assim mesmo**.

> Os prints usam uma equipe de demonstração fictícia. Projeto da comunidade, sem vínculo com a Anthropic.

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
| Regra automática | Botão direito na aba → Regra automática (ex.: `meu-projeto`) |
| Mover / redimensionar janela | Arraste a barra / o canto amarelo |
| Maximizar / minimizar | `▢` / `▁` ou duplo clique na barra; minimizadas vão pro dock |
| Organizar em grade | `▦ ORGANIZAR` |
| Widget flutuante | Minimize o app; feche no ✕ do widget; reabra pela bandeja |
| Bandeja | Clique abre/fecha; botão direito: widget, notificações, iniciar com o Windows, sair |

Legenda da cena: o herói vai até a estação da ferramenta (estante = ler, mesa = editar código, terminal = comandos, globo = web, portal = subagentes, quadro = plano, caldeirão = MCP) · balão = ferramenta atual · `Zzz` na cama = ocioso ·
`!` = status especial · moeda `+10` = nova ação · `-1 HP` = erro de ferramenta · `GAME CLEAR` = sessão encerrada ·
placa `?` laranja = provavelmente esperando sua aprovação (modos padrão e "aceitar edições"; no modo auto não aparece).

### Limites, custo, conquistas e replay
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

**Demonstração sem gastar tokens:** `npx electron tools/record.js <pasta-temporária>` abre o app com uma equipe fictícia e regrava os prints e GIFs deste README (precisa do `ffmpeg`).

`ARCADE_GPU=1` liga a aceleração por GPU (desligada por padrão: ~120 MB a menos de RAM).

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

## Participar

Achou um defeito ou teve uma ideia? Abra uma [issue](https://github.com/Victor-cmda/agent-arcade/issues/new/choose). Para dúvidas e para mostrar o seu esquadrão, use as [Discussions](https://github.com/Victor-cmda/agent-arcade/discussions).

## Licença

[MIT](LICENSE)
