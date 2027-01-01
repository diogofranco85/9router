# Permissões do Bifrost no 9Router

O 9Router lê roles e permissões do Bifrost no login e no webhook. O formato das permissões é `recurso:ação`.

Fonte do mapeamento: `src/lib/auth/bifrost.js`. O SDK `@frani-ai/auth-sdk` trata `recurso:manage` como cobertura de qualquer ação daquele recurso.

## O que cadastrar na aplicação

Cadastre estes três recursos no Bifrost:

| Recurso | Ações aceitas |
|---|---|
| `dashboard` | `read`, `use`, `access`, `manage` |
| `chat` | `read`, `use`, `access`, `manage` |
| `api` | `read`, `use`, `access`, `manage` |

Conjunto mínimo recomendado:

- `dashboard:read`
- `chat:use`
- `api:use`

Alternativa com um único nível por recurso:

- `dashboard:manage`
- `chat:manage`
- `api:manage`

Qualquer uma das ações `read`, `use` ou `access` já libera o recurso correspondente. `manage` também libera, porque cobre as outras ações.

## Roles reconhecidas

| Role | Efeito |
|---|---|
| `admin` | Libera dashboard, chat e API. Abre o console de operador em `/dashboard`. |
| `owner` | Mesmo efeito de `admin`. |
| `administrador` | Mesmo efeito de `admin`. |
| `dashboard` | Equivale a uma permissão de dashboard. |
| `chat` | Equivale a uma permissão de chat. |
| `api` | Equivale a uma permissão de API. |

A role `user` sozinha não libera dashboard, chat nem API.

## O que cada recurso libera

| Recurso | Acesso liberado |
|---|---|
| Dashboard | Workspace do cliente: providers, media providers, combos, uso, quota, logs e APIs de gestão do tenant (`/api/providers`, `/api/combos`, `/api/keys`, `/api/usage`, `/api/oauth`, `/api/media-providers`). |
| Chat | Interface `/chat` e `/api/chat`. |
| API | Criação de API keys em `POST /api/keys`. |

O `/dashboard` de operador não depende da permissão `dashboard`. Ele exige uma role de administrador (`admin`, `owner` ou `administrador`). Sem essa role, páginas exclusivas de operador voltam para `/workspace`.

APIs exclusivas de administrador também exigem a role de admin, entre elas `/api/users`, `/api/projects`, escrita em `/api/settings`, `/api/proxy-pools`, `/api/cloud`, `/api/pricing`, `/api/cli-tools`, `/api/translator` e `/api/tunnel`.

## Atribuição sugerida

| Tipo de usuário | Roles | Permissões |
|---|---|---|
| Administrador / operador | `admin`, `owner` ou `administrador` | Opcional. A role já libera tudo. |
| Cliente SaaS | — | `dashboard:read` e `api:use`. Inclua `chat:use` se o chat também for usado. |
| Somente chat | — | `chat:use` |
| Sem produto liberado | — | Nenhuma das permissões acima. O login segue para a conta. |

## Destino depois do login

A ordem é:

1. Role de administrador → `/dashboard`
2. Permissão ou role de dashboard → `/workspace`
3. Permissão ou role de chat → `/chat`
4. Caso contrário → `/account`

Usuários autenticados sem dashboard e sem chat ainda podem abrir `/account` e `/account/change-password`.

## Sincronização

No login, o 9Router grava no usuário local:

- `permDashboard`, `permChat`, `permApi`
- `bifrostRoles`

O Bifrost é a fonte da verdade. Permissões locais antigas não são mantidas quando o token chega sem a permissão correspondente.

O webhook `{BASE_URL}/api/auth/webhook` atualiza essas flags nos eventos `role.assigned` e `role.removed`. O payload precisa trazer `data.roles` e, se existirem, `data.permissions`.

## Checklist no Bifrost

1. Na aplicação do 9Router, cadastre os recursos `dashboard`, `chat` e `api`.
2. Cadastre as ações usadas: no mínimo `read`/`use`, ou `manage`.
3. Cadastre as roles `admin`, `owner` e `administrador` para operadores.
4. Atribua `dashboard:read` e `api:use` aos clientes SaaS.
5. Confirme que o access token inclui as claims `roles` e `permissions`.
6. Confirme o webhook de roles, bloqueio e desbloqueio.

## Referência rápida

```text
dashboard:read
dashboard:use
dashboard:access
dashboard:manage
chat:read
chat:use
chat:access
chat:manage
api:read
api:use
api:access
api:manage
```

Roles: `admin`, `owner`, `administrador`, `dashboard`, `chat`, `api`.
