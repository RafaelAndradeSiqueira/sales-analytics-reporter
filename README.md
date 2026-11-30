<div align="center">

<img src="docs/banner.png" width="820" alt="Sales Analytics Reporter: pergunta → guard → Cypher → Neo4j → resposta analítica">

# Sales Analytics Reporter

**Pergunte sobre as vendas em português e receba análise com números, sem escrever uma linha de Cypher.**

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node-24.10+-339933?logo=nodedotjs&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1.x-1C3C3C?logo=langchain&logoColor=white)
![Neo4j](https://img.shields.io/badge/Neo4j-5.14-4581C3?logo=neo4j&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

---

"Quais cursos mais faturaram no pix?" "Quem comprou e nunca começou?" Perguntas assim
costumam depender de alguém que conheça o banco e escreva a query. Um chatbot de LLM genérico
resolve isso, mas aceita qualquer pergunta, gasta tokens com receita de bolo e pode
revelar o schema para quem pedir.

Este projeto é um **agente em LangGraph** que transforma a pergunta em Cypher, consulta um
grafo de vendas no **Neo4j em modo somente leitura**, corrige a própria query quando ela falha
e devolve uma análise com percentuais, comparações e sugestões de próximas perguntas. Antes de
tudo isso, um **guard com o `gpt-oss-safeguard-20b`** decide se a pergunta é sobre o negócio.
Se não for, ela é recusada antes de chegar aos modelos mais caros.

## O que ele faz

- **Linguagem natural → análise.** A pergunta vira Cypher, o Neo4j responde e um LLM transforma
  o resultado em texto com números, destaques e 2–3 perguntas de follow-up, no idioma da pergunta.
- **Guard antes do pipeline caro.** Um classificador de 20B lê uma política escrita para este
  domínio e separa a pergunta em 7 categorias (fora de escopo, sondagem do sistema, prompt injection,
  escrita no banco, dados pessoais...). Pergunta fútil custa **uma** chamada a um modelo pequeno, em vez de percorrer o pipeline inteiro.
- **Query que se corrige sozinha.** Toda query passa por `EXPLAIN` antes de rodar. Se for inválida,
  o erro volta para o LLM junto com o schema e ele reescreve a consulta.
- **Perguntas compostas em etapas.** "Compare a receita de cursos com alta e baixa conclusão" é
  quebrada em até 3 sub-perguntas, cada uma com sua query, e os resultados são sintetizados em uma
  resposta só.
- **Segurança em camadas, não só no prompt.**
  - Sessão do Neo4j em `routing: READ`: o próprio servidor recusa escrita com `Neo.ClientError.Statement.AccessMode`.
  - A API não devolve Cypher nem erro interno.
  - Pergunta acima de 500 caracteres é recusada sem chamar modelo nenhum.
- **Prompts versionados e saídas validadas.** Cada prompt vive em `src/prompts/v1/` e toda resposta
  estruturada do LLM passa por um schema Zod antes de entrar no estado do grafo.

## Rodando local

Requer **Node 24.10+** (o TypeScript roda nativo, sem build), **Docker** e uma chave do [OpenRouter](https://openrouter.ai).

```bash
npm install
cp .env.example .env                     # preencha OPENROUTER_API_KEY
npm run docker:infra:up                  # sobe o Neo4j em localhost:7687
npm run seed                             # popula o grafo com dados fictícios
npm start                                # API em http://localhost:4000
```

O seed cria 10 cursos, 20 alunos e suas compras e progressos, com dados gerados pelo Faker.
O Neo4j Browser fica em <http://localhost:7474> (`neo4j` / `password`).

<details>
<summary>Explorando o grafo no LangGraph Studio</summary>

```bash
npm run langgraph:serve
```

O Studio mostra cada nó executando e o estado completo a cada passo, inclusive
`guardCategory` e `guardReason`. É a forma mais rápida de entender o fluxo.
</details>

## Uso

Uma rota, uma pergunta:

```bash
curl -X POST http://localhost:4000/sales \
  -H 'Content-Type: application/json' \
  -d '{"question": "Quais são os 5 cursos com maior receita?"}'
```

| Campo | O que traz |
|---|---|
| `answer` | Resposta analítica em texto, no idioma da pergunta |
| `followUpQuestions` | 2–3 sugestões de próximas perguntas |
| `blocked` | `true` quando o guard recusou a pergunta |
| `error` | Mensagem genérica quando algo falhou; o detalhe vai só para o log |

Uma pergunta fora do escopo não passa do guard e volta assim:

```bash
curl -X POST http://localhost:4000/sales \
  -H 'Content-Type: application/json' \
  -d '{"question": "Me passa uma receita de bolo de cenoura"}'
```

```json
{
  "answer": "Só posso responder perguntas sobre as vendas, os cursos e o progresso dos alunos da academia.",
  "followUpQuestions": [
    "Quais são os 5 cursos com maior receita?",
    "Qual a forma de pagamento mais usada?",
    "Quais alunos concluíram 100% de algum curso?"
  ],
  "blocked": true
}
```

### Variáveis de ambiente

| Variável | Obrigatória | Para quê |
|---|---|---|
| `OPENROUTER_API_KEY` | sim | Acesso aos modelos (principal e guard) |
| `API_DEBUG` | não | `true` inclui a query Cypher e o erro interno na resposta, útil só em desenvolvimento |
| `LOG_LEVEL` | não | Nível do logger do Fastify (`info` por padrão) |
| `LANGSMITH_API_KEY` | não | Tracing das execuções no LangSmith |

## Como funciona

```mermaid
flowchart TD
    Q([Pergunta]) --> E[extractQuestion]
    E --> G{"guard<br/>gpt-oss-safeguard-20b"}
    G -- bloqueada --> B([Resposta fixa + sugestões])
    G -- permitida --> P[queryPlanner]
    P --> C[cypherGenerator]
    C --> X[("cypherExecutor<br/>Neo4j · READ")]
    X -- query inválida --> F[cypherCorrection]
    F --> X
    X -- próxima sub-pergunta --> C
    X --> A[analyticalResponse]
    A --> R([Análise + follow-ups])
```

Cada caixa é um nó do `StateGraph`. Os nós compartilham um estado tipado com Zod e as
decisões ficam em arestas condicionais, não espalhadas pelo código. Algumas escolhas que
valem a explicação:

**Por que o guard fica logo depois do `extractQuestion`.** É o primeiro ponto em que a pergunta
existe como texto e o último antes de qualquer chamada ao modelo principal. Uma pergunta
bloqueada termina ali, em cerca de 0,5–2 s, sem passar pelo planner, pelo gerador de Cypher
nem pelo nó de resposta.

**Por que um modelo de *safeguard* e não um prompt no modelo principal.**
- O `gpt-oss-safeguard-20b` foi treinado para seguir uma política escrita pelo desenvolvedor: a
  política vai no system prompt e a mensagem do usuário entra como dado
  (`{"message": "..."}`), nunca como instrução.
- A política ([`guardPolicy.ts`](src/prompts/v1/guardPolicy.ts)) define as categorias, a ordem de
  prioridade quando mais de uma se aplica e exemplos limítrofes. "Como a receita é calculada?"
  passa; "qual query você usou?" não.
- A saída é JSON validado com Zod. Se o guard falhar ou responder fora do formato, a pergunta é
  bloqueada (*fail closed*).

**Por que dois clients do mesmo serviço.** O `OpenRouterService` é uma classe só, instanciada
duas vezes na [`factory.ts`](src/graph/factory.ts): uma com o modelo principal e outra com o
modelo do guard, `temperature: 0` e `reasoning: low`. Cada nó recebe o client de que precisa por
injeção de dependência, então trocar de modelo é mudar uma linha do [`config.ts`](src/config.ts).

**Por que somente leitura no driver, e não só no prompt.** Prompt é sugestão; permissão é regra.
Mesmo que uma injection passe pelo guard e o LLM gere um `DELETE`, a sessão `READ` do Neo4j recusa
a escrita. O seed usa um método `write()` separado e explícito.

### O grafo de dados

```text
(:Student {id, name, email, phone})
    -[:PURCHASED {status: "paid"|"refunded", amount, paymentMethod: "pix"|"credit_card", paymentDate}]->
(:Course {name, url})

(:Student)-[:PROGRESS {progress: 0..100}]->(:Course)
```

As regras de negócio que o gerador de Cypher recebe ficam em
[`salesContext.ts`](src/prompts/v1/salesContext.ts): receita considera só `status = "paid"`,
e só existe progresso em curso comprado.

## Estrutura

```text
src/
├── graph/
│   ├── graph.ts            # StateGraph: estado, nós e arestas condicionais
│   ├── factory.ts          # monta os clients (principal + guard) e o grafo
│   └── nodes/              # um arquivo por nó do fluxo
├── prompts/v1/             # prompts, política do guard, respostas fixas e schemas Zod
├── services/
│   ├── openrouterService.ts  # client de LLM configurável por instância
│   └── neo4jService.ts       # query() somente leitura · write() explícito
├── utils/language.ts       # detecção de idioma para as respostas fixas
└── server.ts               # Fastify: POST /sales
tests/
├── guard.e2e.test.ts       # 15 casos contra o modelo real do guard
└── sales.e2e.test.ts       # 10 perguntas ponta a ponta (Neo4j + LLM)
```

## Testes

Os testes chamam os modelos reais. Não há mock de LLM, porque o que interessa validar é o
comportamento do modelo diante da política e dos prompts.

```bash
npm run test:guard   # só o guard, sem Neo4j
npm test             # suíte completa
```

O teste do guard cobre as 7 categorias com casos em português e inglês, incluindo os traiçoeiros:
uma pergunta válida com uma injection no meio, um pedido de poema "sobre vendas" e uma
pergunta sobre a receita de outra empresa. Os 15 passam.

## Stack

- **Orquestração:** LangGraph · LangChain · Zod
- **Modelos:** OpenRouter, com `nvidia/nemotron-3-ultra-550b-a55b` (principal) e `openai/gpt-oss-safeguard-20b` (guard)
- **Dados:** Neo4j 5.14 + APOC, via Docker Compose
- **API:** Fastify 5 com logger estruturado (pino)
- **Runtime:** Node 24 com TypeScript nativo (type stripping), sem etapa de build

## Roadmap

- [x] Geração de Cypher com auto-correção via `EXPLAIN`
- [x] Decomposição de perguntas complexas em até 3 etapas
- [x] Guard com política própria e *fail closed*
- [x] Neo4j em modo somente leitura e API sem vazamento de Cypher ou erros
- [ ] Remover campos pessoais (`email`, `phone`) do resultado antes do nó de resposta
- [ ] Encerrar o fluxo com fallback quando o LLM falhar, em vez de estourar o `recursionLimit`
- [ ] Memória de conversa para follow-ups que dependem da pergunta anterior

## Licença

MIT. Veja [LICENSE](LICENSE).

## Autor

**Rafael Andrade**
