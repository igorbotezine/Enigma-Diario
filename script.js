// =====================================================
// 1. CONFIGURAÇÃO DO JOGO
// =====================================================
const TENTATIVAS = 5;
const LETRAS = 5;
const ATRASO_COR = 300;          // milissegundos entre uma cor e a próxima

// Dados do seu projeto no Supabase (Passo 2 da conversa).
// Essa chave é PÚBLICA de propósito: ela só deixa o site chamar a função
// avaliar_palpite. As tabelas continuam trancadas, então ela não revela nada.
const SUPABASE_URL = "https://moxsekjyydrcljsvgcnv.supabase.co";
const SUPABASE_CHAVE = "sb_publishable_P1p2jurcUZqvf0JVPtAC2g_UvsvIODG";

// Tira os acentos de um texto: "fácil" vira "facil", "ç" vira "c"
function normalizar(texto) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Cada navegador ganha um código aleatório, guardado nele mesmo.
// O servidor usa esse código para contar as tentativas de cada pessoa.
function obterCliente() {
  try {
    let id = localStorage.getItem("enigma-cliente");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("enigma-cliente", id);
    }
    return id;
  } catch (erro) {
    return crypto.randomUUID();
  }
}

const clienteId = obterCliente();

// =====================================================
// 2. ELEMENTOS DA PÁGINA
// =====================================================
const tabuleiro = document.getElementById("tabuleiro");
const mensagem = document.getElementById("mensagem");
const teclado = document.getElementById("teclado");
const btnRegras = document.getElementById("btn-regras");
const janelaRegras = document.getElementById("janela-regras");

// =====================================================
// 3. ESTADO DO JOGO (o que o jogo "lembra")
// =====================================================
let linhaAtual = 0;            // em qual tentativa o jogador está
let colunaAtual = 0;           // qual quadrado recebe a próxima letra
let jogoAcabou = false;        // true quando ganhou ou perdeu
let trancado = false;          // true durante a animação das cores
let erroDicionario = false;    // true se o arquivo não carregou
const dicionario = new Map();  // "facil" -> "fácil" (sem acento -> forma correta)
const palavrasTentadas = [];   // palpites já aceitos (sem acento)
const estadoLetras = {};       // cor de cada letra no teclado

// =====================================================
// 4. CRIAÇÃO DO TABULEIRO
// =====================================================
const quadrados = [];   // matriz: quadrados[linha][coluna]
const divsLinhas = [];  // lista das linhas (para a animação de tremer)

for (let linha = 0; linha < TENTATIVAS; linha++) {
  const divLinha = document.createElement("div");
  divLinha.classList.add("linha");

  const quadradosDaLinha = [];

  for (let coluna = 0; coluna < LETRAS; coluna++) {
    const quadrado = document.createElement("div");
    quadrado.classList.add("quadrado");
    divLinha.appendChild(quadrado);
    quadradosDaLinha.push(quadrado);
  }

  quadrados.push(quadradosDaLinha);
  divsLinhas.push(divLinha);
  tabuleiro.appendChild(divLinha);
}

// =====================================================
// 5. CRIAÇÃO DO TECLADO NA TELA
// =====================================================
const FILEIRAS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["Enter", "z", "x", "c", "v", "b", "n", "m", "Backspace"]
];

const botoesTeclas = {}; // guarda cada botão pelo nome da tecla

FILEIRAS.forEach(function (fileira) {
  const divFileira = document.createElement("div");
  divFileira.classList.add("fileira");

  fileira.forEach(function (tecla) {
    const botao = document.createElement("button");
    botao.classList.add("tecla");

    if (tecla === "Enter" || tecla === "Backspace") {
      botao.classList.add("larga");
    }

    botao.textContent = tecla === "Backspace" ? "⌫" : tecla;

    botao.addEventListener("click", function () {
      botao.blur(); // evita que o Enter do teclado "clique" de novo no botão
      processarTecla(tecla);
    });

    botoesTeclas[tecla] = botao;
    divFileira.appendChild(botao);
  });

  teclado.appendChild(divFileira);
});

// =====================================================
// 6. DICIONÁRIO
// =====================================================
async function carregarDicionario() {
  try {
    const resposta = await fetch("palavras.json");

    if (!resposta.ok) {
      throw new Error("Arquivo palavras.json não encontrado");
    }

    const lista = await resposta.json();

    // Para cada palavra, guarda: versão sem acento -> versão correta
    lista.forEach(function (palavra) {
      dicionario.set(normalizar(palavra), palavra);
    });
  } catch (erro) {
    erroDicionario = true;
    mensagem.textContent = "Não consegui carregar o dicionário.";
    console.error(erro);
  }
}


// =====================================================
// 7. FUNÇÕES DO JOGO
// =====================================================

// Mostra um aviso e, se quiser, faz a linha tremer
function mostrarAviso(texto, tremer) {
  mensagem.textContent = texto;

  if (tremer) {
    const linha = divsLinhas[linhaAtual];
    linha.classList.add("tremer");
    setTimeout(function () {
      linha.classList.remove("tremer");
    }, 400);
  }
}

// Junta as letras dos quadrados da linha atual em uma palavra
function lerPalpite() {
  return quadrados[linhaAtual]
    .map(quadrado => quadrado.textContent.toLowerCase())
    .join("");
}

// Manda o palpite para o servidor e recebe de volta só as cores.
// A palavra secreta NUNCA está neste arquivo: ela fica lá no Supabase.
async function conferirNoServidor(palpite) {
  const cabecalhos = {
    "Content-Type": "application/json",
    "apikey": SUPABASE_CHAVE
  };

  // Chaves antigas (começam com eyJ) também vão no Authorization
  if (SUPABASE_CHAVE.startsWith("eyJ")) {
    cabecalhos["Authorization"] = "Bearer " + SUPABASE_CHAVE;
  }

  const resposta = await fetch(SUPABASE_URL + "/rest/v1/rpc/avaliar_palpite", {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify({ p_cliente: clienteId, p_palpite: palpite })
  });

  if (!resposta.ok) {
    throw new Error("O servidor respondeu com erro " + resposta.status);
  }

  return await resposta.json();
}

// Pinta os quadrados da linha, um de cada vez
function pintarLinha(linha, resultado) {
  for (let i = 0; i < LETRAS; i++) {
    setTimeout(function () {
      quadrados[linha][i].classList.add(resultado[i]);
    }, i * ATRASO_COR);
  }
}

// Pinta as letras no teclado (verde vence laranja, laranja vence vermelho)
const PRIORIDADE = { "errado": 1, "lugar-errado": 2, "certo": 3 };

function atualizarTeclado(palpite, resultado) {
  for (let i = 0; i < LETRAS; i++) {
    const letra = palpite[i];
    const novo = resultado[i];
    const antigo = estadoLetras[letra];

    if (!antigo || PRIORIDADE[novo] > PRIORIDADE[antigo]) {
      if (antigo) {
        botoesTeclas[letra].classList.remove(antigo);
      }
      estadoLetras[letra] = novo;
      botoesTeclas[letra].classList.add(novo);
    }
  }
}

// Troca as letras da linha pela forma correta, com acento
function mostrarComAcento(linha, palavra) {
  for (let i = 0; i < LETRAS; i++) {
    quadrados[linha][i].textContent = palavra[i];
  }
}

// Confere o palpite e avança o jogo
async function enviarPalpite() {
  if (colunaAtual < LETRAS) {
    mostrarAviso("Faltam letras.", true);
    return;
  }

  // Lembrete se você ainda não colou o endereço e a chave do Supabase
  if (SUPABASE_URL.startsWith("COLE_AQUI") || SUPABASE_CHAVE.startsWith("COLE_AQUI")) {
    mostrarAviso("Falta colar o endereço e a chave do Supabase no script.js.", false);
    return;
  }

  const palpite = lerPalpite(); // sem acento, em minúsculas

  // Porteiro 1: o dicionário já chegou?
  if (dicionario.size === 0) {
    if (erroDicionario) {
      mostrarAviso("Erro: palavras.json não foi encontrado na pasta do jogo.", false);
    } else {
      mostrarAviso("Carregando o dicionário, tente de novo.", false);
    }
    return;
  }

  // Porteiro 2: a palavra existe?
  if (!dicionario.has(palpite)) {
    mostrarAviso("Essa palavra não existe.", true);
    return;
  }

  // Porteiro 3: já foi tentada?
  if (palavrasTentadas.includes(palpite)) {
    mostrarAviso("Você já tentou essa palavra.", true);
    return;
  }

  // Palpite válido: pergunta ao servidor quais são as cores
  trancado = true; // bloqueia o teclado enquanto espera a resposta
  mensagem.textContent = "Conferindo...";

  let dados;

  try {
    dados = await conferirNoServidor(palpite);
  } catch (erro) {
    console.error(erro);
    trancado = false;
    mostrarAviso("Sem conexão com o servidor. Tente de novo.", false);
    return;
  }

  // O servidor pode responder com um erro combinado
  if (dados.erro) {
    trancado = false;

    if (dados.erro === "jogo_encerrado") {
      jogoAcabou = true;
      mostrarAviso("Você já jogou hoje. Volte amanhã!", false);
    } else if (dados.erro === "repetida") {
      mostrarAviso("Você já tentou essa palavra.", true);
    } else if (dados.erro === "sem_palavra_hoje") {
      mostrarAviso("Ainda não há palavra para hoje.", false);
    } else {
      mostrarAviso("Algo deu errado. Tente de novo.", false);
    }
    return;
  }

  // Deu certo: agora sim o palpite conta
  palavrasTentadas.push(palpite);
  const resultado = dados.cores;
  const linhaDoPalpite = linhaAtual;

  // Se acertou, o servidor mandou a palavra com o acento dela;
  // senão, usamos a forma do dicionário
  const formaCorreta = dados.acertou ? dados.palavra : dicionario.get(palpite);
  mostrarComAcento(linhaDoPalpite, formaCorreta);

  mensagem.textContent = "";
  pintarLinha(linhaDoPalpite, resultado);

  // Espera as cores terminarem para decidir o que acontece
  setTimeout(function () {
    atualizarTeclado(palpite, resultado);

    if (dados.acertou) {
      mensagem.textContent = "Você acertou! 🎉";
      jogoAcabou = true;
    } else if (dados.fim) {
      mensagem.textContent = "Você errou! A palavra era " + dados.palavra.toUpperCase() + ".";
      jogoAcabou = true;
    } else {
      linhaAtual++;
      colunaAtual = 0;
    }

    trancado = false;
  }, LETRAS * ATRASO_COR + 100);
}

// Pergunta ao servidor como está a partida de hoje deste navegador
async function buscarEstadoHoje() {
  const cabecalhos = {
    "Content-Type": "application/json",
    "apikey": SUPABASE_CHAVE
  };

  if (SUPABASE_CHAVE.startsWith("eyJ")) {
    cabecalhos["Authorization"] = "Bearer " + SUPABASE_CHAVE;
  }

  const resposta = await fetch(SUPABASE_URL + "/rest/v1/rpc/estado_hoje", {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify({ p_cliente: clienteId })
  });

  if (!resposta.ok) {
    throw new Error("O servidor respondeu com erro " + resposta.status);
  }

  return await resposta.json();
}

// Se a pessoa recarregou a página no meio (ou depois) da partida,
// redesenha as linhas que ela já jogou hoje, sem animação.
async function restaurarPartida() {
  if (SUPABASE_URL.startsWith("COLE_AQUI") || SUPABASE_CHAVE.startsWith("COLE_AQUI")) {
    return;
  }

  trancado = true; // ninguém digita enquanto o jogo se refaz

  try {
    const estado = await buscarEstadoHoje();
    const lista = estado.palpites || [];

    lista.forEach(function (item, linha) {
      const palpite = item.p;
      const cores = item.c;
      const ehAFinal = estado.acertou && linha === lista.length - 1;

      // forma com acento: a palavra secreta (se acertou) ou a do dicionário
      const forma = ehAFinal ? estado.palavra : (dicionario.get(palpite) || palpite);

      for (let i = 0; i < LETRAS; i++) {
        quadrados[linha][i].textContent = forma[i];
        quadrados[linha][i].classList.add("preenchido", cores[i]);
      }

      palavrasTentadas.push(palpite);
      atualizarTeclado(palpite, cores);
    });

    linhaAtual = lista.length;
    colunaAtual = 0;

    if (estado.acertou) {
      mensagem.textContent = "Você acertou! 🎉 Volte amanhã para a próxima palavra.";
      jogoAcabou = true;
    } else if (estado.fim) {
      mensagem.textContent = "Você errou! A palavra era " + estado.palavra.toUpperCase() + ". Volte amanhã!";
      jogoAcabou = true;
    }
  } catch (erro) {
    // Sem conexão agora: o jogo começa em branco; o servidor confere no Enter
    console.error(erro);
  }

  trancado = false;
}

// Recebe qualquer tecla (do teclado do computador ou da tela)
function processarTecla(tecla) {
  if (jogoAcabou || trancado) {
    return;
  }

  // Se for uma letra (inclusive ç, á, ã...), vira a letra sem acento
  const letra = tecla.length === 1 ? normalizar(tecla).toLowerCase() : "";

  if (/^[a-z]$/.test(letra)) {
    if (colunaAtual < LETRAS) {
      mensagem.textContent = "";
      quadrados[linhaAtual][colunaAtual].textContent = letra;
      quadrados[linhaAtual][colunaAtual].classList.add("preenchido");
      colunaAtual++;
    }
  } else if (tecla === "Backspace") {
    if (colunaAtual > 0) {
      mensagem.textContent = "";
      colunaAtual--;
      quadrados[linhaAtual][colunaAtual].textContent = "";
      quadrados[linhaAtual][colunaAtual].classList.remove("preenchido");
    }
  } else if (tecla === "Enter") {
    enviarPalpite();
  }
}

// =====================================================
// 8. TECLADO DO COMPUTADOR
// =====================================================
document.addEventListener("keydown", function (evento) {
  // Com a janela de regras aberta, o jogo não recebe teclas
  if (janelaRegras.open) {
    return;
  }

  // Ignora atalhos como Ctrl+C e Ctrl+R
  if (evento.ctrlKey || evento.metaKey || evento.altKey) {
    return;
  }

  // Evita que o Enter "aperte" um botão que esteja com o foco
  if (evento.key === "Enter") {
    evento.preventDefault();
  }

  processarTecla(evento.key);
});

// =====================================================
// 8b. COMEÇAR: carrega o dicionário e refaz a partida de hoje
// =====================================================
carregarDicionario().then(restaurarPartida);

// =====================================================
// 9. BOTÃO REGRAS E JANELA DE REGRAS
// =====================================================
const CHAVE_REGRAS = "enigma-regras-vistas";

// Lê e grava no navegador se a pessoa já abriu as regras.
// try/catch: se o navegador bloquear o armazenamento, o jogo segue normal.
function jaViuRegras() {
  try {
    return localStorage.getItem(CHAVE_REGRAS) === "sim";
  } catch (erro) {
    return false;
  }
}

function marcarRegrasVistas() {
  try {
    localStorage.setItem(CHAVE_REGRAS, "sim");
  } catch (erro) {
    // sem armazenamento: tudo bem
  }
}

// Quem nunca abriu as regras: elas se abrem sozinhas, depois da animação do título
if (!jaViuRegras()) {
  document.body.classList.add("chama");

  setTimeout(function () {
    if (!janelaRegras.open) {
      janelaRegras.showModal();
      marcarRegrasVistas();
      document.body.classList.remove("chama");
    }
  }, 1600);
}

btnRegras.addEventListener("click", function () {
  janelaRegras.showModal();
  marcarRegrasVistas();
  document.body.classList.remove("chama");
});

document.getElementById("fechar-regras").addEventListener("click", function () {
  janelaRegras.close();
});

document.getElementById("entendi").addEventListener("click", function () {
  janelaRegras.close();
});

// Clicar fora da caixa (no fundo escuro) também fecha
janelaRegras.addEventListener("click", function (evento) {
  if (evento.target === janelaRegras) {
    janelaRegras.close();
  }
});

// Ao fechar, tira o foco dos botões para o Enter do jogo não clicar neles
janelaRegras.addEventListener("close", function () {
  btnRegras.blur();
  if (document.activeElement) {
    document.activeElement.blur();
  }
});