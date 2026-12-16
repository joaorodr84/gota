# Privacy, impact assessment and breach procedure

Written on 15 December 2026 for GOTA-84. English first, Portuguese after it
([Português](#português)). This is the owner's own reasoning and record, **not legal advice**.

**Who this is for.** Gota holds health data of the owner and the owner's household, kept by the
owner for the household's own use. Nobody else has an account, and none can be made through the
app ([hosting-plan.md](hosting-plan.md), "Legal basis"). Everything below is written as if the
GDPR applied in full, because health data is special category (article 9) and the design should
not depend on an exemption holding. **Before anyone outside the household is served, stop and get
advice**: the owner would become a controller of that person's health data and every "household"
sentence on this page stops being true.

Things in square brackets are filled in when the host is chosen and the account is made
(GOTA-68 "Still open"). Nothing here claims a fact about a provider that has not been checked.

---

## 1. What is kept

| What | Where | Protection at rest | Kept until |
| --- | --- | --- | --- |
| Account: user name, password hash (scrypt), theme and reminder settings | `app_user` | Password hashed; the rest plain | The account is deleted |
| Two-factor secret, recovery code hashes | `app_user`, `recovery_code` | Secret sealed with `GOTA_FILE_KEY`; codes hashed | The account is deleted |
| Sessions | `session` | Only a hash of the cookie | 7 days, or sign-out |
| People: name, date of birth, beneficiary number | `person` | AES-256-GCM sealed (GOTA-97) | The person or account is deleted |
| Reports and results: laboratory, date, every value and unit, notes | `report`, `result` | **Plain columns** | The report, person or account is deleted |
| The original PDFs | `report_file` | AES-256-GCM, key outside the database | With the report |
| Reference ranges printed by labs | `reference_range` | Plain; no person in it | The account is deleted |
| Medication: medicines, prescriptions, visits, health service number | `medicine`, `prescription`, `visit`, `person_private` | AES-256-GCM sealed | With the person or account |
| Prescription guide PDFs (print the pharmacy codes) | `prescription.file` | AES-256-GCM sealed | With the prescription |
| Sign-in failures: a name or address key and a count | `login_failure` | Plain, no health data | 15 minutes after the last failure |
| Job heartbeat, instance claim | `job_run`, `instance` | No personal data | Always |
| Request log: time, request id, route pattern, status, milliseconds, error code | Platform log | No health data by design, tested ([monitoring.md](monitoring.md)) | [the platform's log retention; set it to 30 days or less] |
| Encrypted backups | Off-host storage | Whole file AES-256-GCM, a different key | `GOTA_BACKUP_KEEP_DAYS`, default 30 days |

Not kept: the clear-text password, any analytics, any advertising identifier, any copy sent to an
AI service (AI may write a parser, never runs one). The alert mail says how many things are due and
names no person or medicine.

## 2. Why

To show a household's blood-analysis results across laboratories and keep medication on time,
which is the whole purpose of the app. Each item above is something the screen shows or something
needed to sign in safely. A value the app does not show is not stored.

## 3. Who can see it

- **Each user, only their own people.** One account cannot read another's; this is tested.
- **The owner, as the person who runs the server.** The owner can reach the database and holds the
  key, so can read everything. That is a fact of self-hosting, not a feature.
- **The hosting provider**, technically: it runs the containers, so it could read the running
  server's memory. Sealed columns protect a copied database, not that. The owner accepted this
  limit (GOTA-68). The provider's data processing agreement and region are checked before the
  first deploy: [provider, region, agreement date].
- **The mail provider** sees only the alert text above and the owner's address.
- **The backup storage provider** sees encrypted files and their sizes.
- **Nobody else.** No third-party error tracker, analytics or fonts: the page allows nothing from
  other origins.

## 4. Where it is stored

Postgres on the host, in the EU region [region], and the encrypted backups in storage in the EU
[provider]. Nothing leaves the EU. The two keys (`GOTA_FILE_KEY`, `GOTA_BACKUP_KEY`) are secrets of
the platform; the owner keeps the only other copy of the file key offline
([secrets.md](secrets.md)).

## 5. Rights

A user can download everything and delete the account on the account page (GOTA-83); the data
leaves the backups within 30 days ([storage-and-security.md](storage-and-security.md)). To correct
a value, the user edits the person, or deletes the report and adds it again. Asking the owner is
the only other route, since the owner is the only operator.

## 6. Impact assessment (GDPR article 35)

**Is one needed?** Health data in a small household tool is not on the large-scale list, but the
data is as sensitive as data gets, so it is done anyway, short.

| Risk | Likelihood | Harm | What reduces it | What is left |
| --- | --- | --- | --- | --- |
| A stranger signs in (stolen or guessed password) | Medium on the internet | High: results and medicines exposed | No sign-up; 14-character minimum; two-factor required; lock after 5 failures per name and 20 per address, kept in the database; HTTPS only | A phished password and code together |
| A database dump leaks (host breach, bad backup handling) | Low | High | PDFs and medication sealed; backups fully encrypted under a separate key; Postgres not published on a port | Results, dates and laboratories are plain columns, so a dump exposes them, though not whose they are by name (names, birth dates and beneficiary numbers are sealed). Accepted so results can be compared and charted; the host's disk and access controls are the cover |
| The file key or backup key leaks, or is lost | Low | Leak: high. Loss: every PDF and medication record unreadable | Secrets in the platform, never in the image or git; key rotation (`npm run rekey`); the owner's offline copy | Losing both copies of the key; see the runbook |
| The provider reads the data | Low | High | Contract and region checks; sealed columns | Memory of the running server is readable by the provider by nature |
| Health data reaches a third party through logs or errors | Low | High | Logs carry no health data and a test with invented names guards it; no third-party error tracker | A future change that logs a body; the test is the guard |
| Upload attacks (huge or malicious PDF) | Medium | Medium: outage, not leak | Size, page, time and concurrency limits | Documented in GOTA-77 |
| A deleted account stays in a backup | Certain, for a while | Low | Pruned within 30 days; the screen says so | Retention locks on the bucket make it longer |
| Someone outside the household is given an account | Owner's choice | High: owner becomes a controller | This page says stop and get advice | Depends on the owner |

**Conclusion.** With a closed household, the controls above leave the risk acceptable for the
owner. It is not acceptable to serve strangers on this design without advice and a review of this
page. The assessment is repeated when the host is chosen, after the security review (GOTA-87), and
whenever a new kind of data is stored.

## 7. If personal data is breached: the first 72 hours

A breach is any loss, leak, or unauthorised reach of the data: a lost key, a leaked backup, a
signed-in stranger, a provider incident, a log that held health data. The clock starts when the
owner **becomes aware**, and 72 hours is the time to tell the supervisory authority where a risk
to people is likely. Where it is not, write down why instead.

**First hour: stop it.**

1. Write the time and what was noticed. Keep a running log from here, in a private place.
2. Stop the harm: if a password may be known, delete that user's sessions (`delete from session where user_id = …`) and change the password; if a key leaked, rotate it (`npm run rekey`, [secrets.md](secrets.md)); if the server is being abused, take it down on the platform.
3. Keep evidence: platform logs, deploy log, the time of the last good backup. Do not clean up first.

**By hour 24: understand it.**

4. What data, whose, and how many people? Which of it was sealed, which plain (section 1)?
5. How did it happen, and is it still happening?

**By hour 72: tell.**

6. Where a risk to the people's rights is likely (health data nearly always is), notify the
   Portuguese supervisory authority, the CNPD, through its breach form on cnpd.pt, with: what
   happened, the categories and number of people, the likely consequences, and what has been done.
   If it is not all known yet, send what is known and add later.
7. If the risk is **high** (readable health data in someone else's hands), also tell the people
   concerned, plainly and without delay: what happened, what it may mean for them, what to do, and
   whom to ask.
8. Record it whatever the outcome: facts, effects and actions, and the decision on whether to
   notify. Keep the record in the owner's private notes, not in this public repository.

**Afterwards.** Fix the cause, add the test that would have caught it, and repeat the assessment in
section 6. If the provider is the cause, its agreement says what it must tell the owner and how
fast; its contact is [provider's security contact].

---

# Português

Escrito em 15 de dezembro de 2026 para a GOTA-84. É o raciocínio e o registo do próprio dono,
**não é aconselhamento jurídico**.

**Para quem é.** O Gota guarda dados de saúde do dono e do seu agregado familiar, mantidos pelo dono
para uso do próprio agregado. Mais ninguém tem conta e a aplicação não permite criar contas
([hosting-plan.md](hosting-plan.md), "Legal basis"). Tudo o que se segue está escrito como se o RGPD
se aplicasse por inteiro, porque os dados de saúde são de categoria especial (artigo 9.º) e o
desenho não deve depender de uma isenção. **Antes de servir alguém fora do agregado, parar e pedir
aconselhamento:** o dono passaria a ser responsável pelo tratamento dos dados de saúde dessa pessoa
e todas as frases sobre o "agregado" deixam de ser verdade.

O que está entre parênteses retos preenche-se quando se escolher o alojamento e se criar a conta
(GOTA-68, "Still open"). Nada aqui afirma um facto sobre um fornecedor que ainda não foi verificado.

## 1. O que se guarda

| O quê | Onde | Proteção em repouso | Até quando |
| --- | --- | --- | --- |
| Conta: nome de utilizador, hash da palavra-passe (scrypt), tema e lembretes | `app_user` | Palavra-passe em hash; o resto em claro | Até a conta ser apagada |
| Segredo de dois passos, hashes dos códigos de recuperação | `app_user`, `recovery_code` | Segredo selado com `GOTA_FILE_KEY`; códigos em hash | Até a conta ser apagada |
| Sessões | `session` | Só um hash do cookie | 7 dias, ou ao terminar a sessão |
| Pessoas: nome, data de nascimento, número de beneficiário | `person` | Selados com AES-256-GCM (GOTA-97) | Até a pessoa ou a conta serem apagadas |
| Relatórios e resultados: laboratório, data, valores, unidades, notas | `report`, `result` | **Colunas em claro** | Até o relatório, a pessoa ou a conta serem apagados |
| Os PDF originais | `report_file` | AES-256-GCM, chave fora da base de dados | Com o relatório |
| Limites de referência impressos pelos laboratórios | `reference_range` | Em claro; sem pessoas | Até a conta ser apagada |
| Medicação: medicamentos, receitas, consultas, número de utente | `medicine`, `prescription`, `visit`, `person_private` | Selados com AES-256-GCM | Com a pessoa ou a conta |
| PDF das guias de receita (imprimem os códigos da farmácia) | `prescription.file` | Selados com AES-256-GCM | Com a receita |
| Falhas de início de sessão: chave de nome ou endereço e uma contagem | `login_failure` | Em claro, sem dados de saúde | 15 minutos após a última falha |
| Pulsação das tarefas, reivindicação da instância | `job_run`, `instance` | Sem dados pessoais | Sempre |
| Registo de pedidos: hora, id, padrão da rota, estado, milissegundos, código de erro | Registo da plataforma | Sem dados de saúde por desenho, com teste ([monitoring.md](monitoring.md)) | [retenção do registo da plataforma; definir 30 dias ou menos] |
| Cópias de segurança cifradas | Armazenamento fora do servidor | Ficheiro inteiro cifrado com AES-256-GCM, outra chave | `GOTA_BACKUP_KEEP_DAYS`, por omissão 30 dias |

Não se guarda: a palavra-passe em claro, estatísticas, identificadores publicitários, nem cópias
enviadas a um serviço de IA (a IA pode escrever um leitor, nunca o executa). O e-mail de aviso diz
quantas coisas estão por tratar e não nomeia pessoas nem medicamentos.

## 2. Porquê

Para mostrar os resultados de análises de um agregado entre laboratórios e manter a medicação em
dia, que é todo o propósito da aplicação. Cada item é algo que o ecrã mostra ou que é preciso para
entrar em segurança. O que a aplicação não mostra não se guarda.

## 3. Quem pode ver

- **Cada utilizador, só as suas pessoas.** Uma conta não lê outra; está testado.
- **O dono, que gere o servidor.** Alcança a base de dados e tem a chave, por isso pode ler tudo.
  É um facto de gerir o próprio servidor, não uma funcionalidade.
- **O fornecedor de alojamento**, tecnicamente: corre os contentores e poderia ler a memória do
  servidor em execução. As colunas seladas protegem uma base de dados copiada, não isto. O dono
  aceitou este limite (GOTA-68). O acordo de subcontratação e a região verificam-se antes da
  primeira instalação: [fornecedor, região, data do acordo].
- **O fornecedor de correio** vê apenas o texto do aviso acima e o endereço do dono.
- **O fornecedor das cópias de segurança** vê ficheiros cifrados e os seus tamanhos.
- **Mais ninguém.** Sem registo de erros de terceiros, estatísticas nem tipos de letra externos.

## 4. Onde fica

Postgres no servidor, na região da UE [região], e as cópias cifradas em armazenamento na UE
[fornecedor]. Nada sai da UE. As duas chaves (`GOTA_FILE_KEY`, `GOTA_BACKUP_KEY`) são segredos da
plataforma; o dono guarda a única outra cópia da chave dos ficheiros, fora de linha
([secrets.md](secrets.md)).

## 5. Direitos

Cada utilizador pode descarregar tudo e apagar a conta na página da conta (GOTA-83); os dados saem
das cópias de segurança em 30 dias ([storage-and-security.md](storage-and-security.md)). Para
corrigir um valor, edita-se a pessoa, ou apaga-se o relatório e junta-se de novo. Pedir ao dono é a
única outra via, porque o dono é o único operador.

## 6. Avaliação de impacto (RGPD, artigo 35.º)

**É preciso?** Dados de saúde numa ferramenta familiar pequena não estão na lista de grande escala,
mas são dos mais sensíveis que existem; faz-se na mesma, de forma curta. A tabela de riscos está na
secção 6 em inglês; as medidas e o que fica por cobrir são os mesmos:

- **Entrada de um desconhecido:** sem registo aberto, palavra-passe de 14 ou mais caracteres,
  segundo fator obrigatório, bloqueio após 5 falhas por nome e 20 por endereço, só HTTPS. Resta
  uma palavra-passe e um código obtidos em conjunto por burla.
- **Fuga da base de dados:** PDF e medicação selados, cópias cifradas com outra chave, Postgres sem
  porta pública. Resta que os resultados, as datas e os laboratórios estão em claro (sem o nome nem
  a data de nascimento, que estão selados), aceite para poderem ser comparados e desenhados.
- **Fuga ou perda da chave:** segredos na plataforma, rotação com `npm run rekey`, cópia fora de
  linha do dono. Perder as duas cópias torna ilegíveis todos os PDF e a medicação.
- **O fornecedor lê os dados:** verificação de contrato e região; colunas seladas. A memória do
  servidor em execução é legível pelo fornecedor por natureza.
- **Dados de saúde em registos ou erros:** registos sem dados de saúde, com teste de nomes
  inventados; sem registo de erros de terceiros.
- **Ficheiros maliciosos ou enormes:** limites de tamanho, páginas, tempo e simultaneidade (GOTA-77).
- **Conta apagada ainda numa cópia:** sai em 30 dias; um bloqueio de retenção no armazenamento
  alonga o prazo.
- **Conta para alguém fora do agregado:** decisão do dono; esta página manda parar e pedir
  aconselhamento.

**Conclusão.** Com um agregado fechado, o risco restante é aceitável para o dono. Não é aceitável
servir desconhecidos com este desenho sem aconselhamento e sem rever esta página. A avaliação
repete-se ao escolher o alojamento, depois da revisão de segurança (GOTA-87) e sempre que se
guardar um novo tipo de dados.

## 7. Se houver uma violação de dados pessoais: as primeiras 72 horas

Violação é qualquer perda, fuga ou acesso não autorizado: uma chave perdida, uma cópia divulgada,
um desconhecido com sessão iniciada, um incidente do fornecedor, um registo que tenha ficado com
dados de saúde. As 72 horas contam desde que o dono **tem conhecimento**, e são o prazo para
notificar a autoridade de controlo quando é provável um risco para as pessoas. Se não for, escreve-se
porquê.

**Na primeira hora: parar.**

1. Anotar a hora e o que se notou; manter um diário a partir daqui, num sítio privado.
2. Travar o dano: se uma palavra-passe pode ser conhecida, apagar as sessões do utilizador e mudá-la;
   se uma chave vazou, rodá-la (`npm run rekey`, [secrets.md](secrets.md)); se o servidor está a ser
   abusado, desligá-lo na plataforma.
3. Guardar provas: registos da plataforma, registo de instalações, hora da última cópia boa. Não
   limpar antes.

**Até às 24 horas: perceber.**

4. Que dados, de quem e de quantas pessoas? Quais estavam selados e quais em claro (secção 1)?
5. Como aconteceu, e ainda está a acontecer?

**Até às 72 horas: comunicar.**

6. Se é provável um risco para os direitos das pessoas (com dados de saúde quase sempre é), notificar
   a autoridade de controlo portuguesa, a CNPD, pelo formulário de violações em cnpd.pt, com: o que
   aconteceu, as categorias e o número de pessoas, as consequências prováveis e o que já foi feito.
   Se ainda não se sabe tudo, enviar o que se sabe e completar depois.
7. Se o risco é **elevado** (dados de saúde legíveis nas mãos de outrem), informar também as pessoas
   em causa, sem demora e com clareza: o que aconteceu, o que pode significar, o que fazer e a quem
   perguntar.
8. Registar sempre: factos, efeitos, medidas e a decisão de notificar ou não. O registo fica nas
   notas privadas do dono, não neste repositório público.

**Depois.** Corrigir a causa, acrescentar o teste que a teria apanhado e repetir a avaliação da
secção 6. Se a causa for o fornecedor, o acordo diz o que ele tem de comunicar e com que rapidez;
contacto: [contacto de segurança do fornecedor].
