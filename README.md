# Subvisor

Ferramenta de anotação de imagens (segmentação por polígonos) com predição assistida por inteligência artificial (HQ-SAM via ONNX Runtime) e exportação multi-formato.

## Funcionalidades

- **Anotação manual de polígonos:** criação e edição de vértices em Canvas 2D com zoom centrado no cursor, pan, seleção múltipla, rotação da ordem dos pontos e histórico Undo/Redo (20 passos por imagem).
- **Gerenciamento de classes:** modal dedicado para listar, selecionar, criar, editar/renomear e excluir classes (cor, limite de pontos e enumeração de vértices), com migração automática para `default` em caso de exclusão.
- **Gerenciamento de pontos ("bolinhas"):** reamostragem uniforme de polígonos para `N` vértices exatos, simplificação fechada de contorno (Ramer–Douglas–Peucker) e configuração de limite de pontos por classe ou global.
- **Predição assistida por IA (HQ-SAM):** segmentação via prompt de pontos (objeto/fundo) ou caixa (*bounding box*), troca dinâmica de checkpoints do decoder ONNX e cache de embeddings em memória e disco.
- **Persistência e autosave:** gravação automática com *debounce* (1,5 s) e salvamento manual (`Ctrl+S` / `Ctrl+Shift+S`) tanto via backend quanto diretamente em pastas locais via *File System Access API*.
- **Exportação:** empacotamento `.zip` contendo XML padrão, XML legado ("Folhas") e COCO JSON, com opção de download pelo navegador ou gravação direta em diretório local via backend.
- **Interface e empacotamento:** tema claro/escuro, controle visual de encerramento do servidor (botão na barra superior + *System Tray*) e geração de pacote nativo Linux (`app-image` e `.deb`) via `jpackage` com frontend e runtime Java embutidos.

## Stack Tecnológica

### Backend (`server/`)

| Componente | Tecnologia / Versão |
|------------|---------------------|
| Linguagem / Target | Java 17 (compatível com JDK 17–24) |
| Framework | Spring Boot `3.5.16` |
| Build | Gradle `8.14.8` (wrapper) |
| Inferência IA | Microsoft ONNX Runtime `1.32.0` |
| Visão Computacional | OpenCV (`org.openpnp:opencv`) `4.9.0-0` |
| Utilitários / Logs | Apache Commons IO `2.22.0`, Lombok `1.18.48`, Logback |

### Frontend (`client/`)

| Componente | Tecnologia / Versão |
|------------|---------------------|
| Core | JavaScript ES Modules, HTML5 Canvas 2D (`Path2D`), SCSS (`@use`) |
| Bundler | Parcel `2.16.4` (`@parcel/transformer-sass` `2.16.4`, `sass` `1.99.0`) |
| Bibliotecas | `bootstrap-icons` `1.13.2`, `jszip` `3.10.2`, `file-saver` `2.0.5` |
| Lint / Formatação | ESLint `9.39.5` (flat config), Prettier `3.10.2` |
| Runtime | Node.js `18+` |

## Arquitetura e Estrutura

```text
.
├── client/
│   ├── index.html                    # Interface principal, modais e barra de status
│   ├── eslint.config.mjs             # Configuração ESLint 9 (flat config)
│   ├── style/                        # SCSS modular (colors, style, stats-bar, datasets-list, custom-select, form, modals)
│   └── src/
│       ├── index.js                  # Entrypoint da aplicação
│       ├── app.js                    # Estado global, eventos de canvas e atalhos de teclado
│       ├── renderer.js               # Renderização Canvas 2D (zoom, pan, vértices, enumeração, spinners)
│       ├── tools.js                  # Modos de ferramenta (Edit, PredictPoints, PredictBox)
│       ├── polygon-points.js         # Algoritmos geométricos (reamostragem uniforme e Douglas-Peucker fechado)
│       ├── storage.js                # Abstração de persistência (backend REST vs File System Access API)
│       ├── autosave.js               # Debounce de salvamento automático e proteção contra edições concorrentes
│       ├── history.js                # Pilha de Undo/Redo por imagem
│       ├── api-consumer.js           # Cliente HTTP para /api/*
│       ├── utils.js                  # Utilitários geométricos e controle de modais
│       ├── handlers/                 # Controladores de UI (classes, pontos, datasets, drag-drop, export, settings, theme, infos, checkpoints, shutdown)
│       └── parsers/                  # Serialização e leitura (default XML, Folhas XML, COCO JSON)
└── server/
    ├── build.gradle                  # Dependências, testes e tasks de empacotamento jpackage
    ├── packaging/subvisor.png        # Ícone 256x256 para pacotes nativos
    └── src/
        ├── main/
        │   ├── resources/
        │   │   ├── logback-spring.xml # Logback (arquivo ativo + rotação diária/10MB, retenção 30d/200MB)
        │   │   └── models/            # Modelos ONNX opcionais (encoder.onnx, decoder.onnx — não versionados)
        │   └── java/com/subvisor/server/
        │       ├── App.java           # Bootstrap Spring Boot, OpenCV, diretórios ~/subvisor, navegador e SystemTray
        │       ├── api/
        │       │   ├── DatasetApi.java     # Endpoints /api/datasets/*
        │       │   ├── NNApi.java          # Endpoints /api/nn/*
        │       │   └── AppLifecycleApi.java # Endpoints /api/app/*
        │       ├── models/            # DTOs imutáveis (Java records)
        │       └── neuralnetwork/
        │           ├── SamHq.java     # Sessões ONNX Runtime e extração/aproximação de contornos OpenCV
        │           └── Embeddings.java # Cache de embeddings em memória e disco
        └── test/                      # Testes JUnit 5 (contexto Spring, exportação, Logback/OpenCV e lifecycle)
```

## API REST

Servidor HTTP em `http://localhost:8080`:

| Grupo | Endpoint | Descrição |
|-------|----------|-----------|
| Datasets | `GET /api/datasets/list`, `/dir`, `/dataset-info`, `/open` | Listagem, metadados e abertura de pastas em `~/subvisor/datasets` |
| Anotações | `GET /api/datasets/annotation`, `POST /api/datasets/save-annotation` | Leitura e gravação de XMLs |
| Classes | `POST /api/datasets/save-config` | Gravação concorrente (`ReentrantLock`) de `config.json` |
| Exportação | `POST /api/datasets/export` | Gravação de `.zip` em diretório local absoluto sem sobrescrita |
| IA (HQ-SAM) | `GET /api/nn/predict`, `GET /api/nn/checkpoints`, `POST /api/nn/load-checkpoint` | Inferência de contornos (`503` se modelos ausentes) e troca de decoders |
| Ciclo de vida | `GET /api/app/health`, `POST /api/app/shutdown` | Verificação de saúde e encerramento gracioso (restrito a loopback) |

## Diretórios de Runtime, Dados e Logs

Em tempo de execução o backend utiliza `~/subvisor/`:

```text
~/subvisor/
├── datasets/       # Pastas de datasets (.jpg, .jpeg, .png, .webp), annotations/*.xml e config.json
├── checkpoints/    # Decoders .onnx adicionais selecionáveis pela interface
├── embeddings/     # Cache binário (.emb) de embeddings gerados pelo encoder HQ-SAM
└── logs/           # subvisor.log (rotação diária / 10 MB, máximo 30 dias e teto de 200 MB)
```

Modelos ONNX (opcionais; sem eles a anotação manual opera normalmente e `/api/nn/predict` retorna `503`):
- `server/src/main/resources/models/encoder.onnx`
- `server/src/main/resources/models/decoder.onnx`

## Comandos de Desenvolvimento, Build e Empacotamento

```bash
# Backend (porta 8080) e testes
cd server
./gradlew test
./gradlew bootRun

# Frontend (dev server na porta 1234, build e lint)
cd client
npm install
npm start
npm run build
npx eslint .

# Pacotes nativos Linux com frontend e JVM embutidos (saída em server/build/dist/)
cd server
./gradlew packageAll      # gera app-image (Subvisor/) e instalador .deb (subvisor_1.0.0-1_amd64.deb)
```

## Licença

GPL-3.0-or-later.
