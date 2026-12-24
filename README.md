# Buscador de projetos no GitHub

Escreva o que procura em português, como "app para logística", e veja os projetos do GitHub com resumo e explicação traduzidos.

A área Explorar lista os projetos do GitHub por estrelas, em alta, novidades e cópias, com filtros de tema, linguagem, estrelas, período e licença.

Site: https://wellintontews.github.io/buscador-github/

A página é o arquivo `index.html`, e a pasta `img` tem as imagens dos temas do início. Usa a API pública do GitHub, com limite de buscas por minuto, e tradução automática.

As imagens dos temas são telas dos projetos Fleetbase, Grocy, TastyIgniter, Whaticket, Actual, Easy!Appointments, Frappe Learning e ERPNext, e pertencem aos seus autores.

A lista "Em alta" vem de uma tarefa diária do GitHub Actions (`.github/workflows/em-alta.yml`). Ela lê a página de tendências do dia, busca os dados na API do GitHub e salva tudo na pasta `dados`. As listas da semana e do mês são calculadas com esse histórico.
