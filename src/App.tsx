import { useEffect, useState } from 'react';
import { Check, Copy, Download, Code2, Eye, Wrench } from 'lucide-react';

type ViewMode = 'preview' | 'code' | 'fixes';

const FIX_LOG: Array<{ area: string; issue: string; resolution: string }> = [
  {
    area: 'CSS / Botões',
    issue: 'Bloco .b possuía seletores aninhados inválidos (.b { .b, a.b { ... } }) e regras duplicadas.',
    resolution: 'Estrutura CSS corrigida, unificada e organizada em 9 seções com variáveis completas.'
  },
  {
    area: 'CSS / Variável --or',
    issue: 'var(--or) era referenciada em alertas, calendário fiscal e status sem estar definida no :root.',
    resolution: 'Adicionada --or (#f5b041), --or-soft e --rd-soft com contraste AA sobre superfícies escuras.'
  },
  {
    area: 'CSS / Inputs e Tabelas',
    issue: 'Checkboxes e inputs de arquivo herdavam padding/largura fixa (330px quebrando mobile); tabelas sem thead/tbody.',
    resolution: 'Seletores isolados por tipo de input, largura responsiva, foco acessível e wrapper .tbl-wrap com tabular-nums.'
  },
  {
    area: 'JS / Notas Fiscais',
    issue: 'nfe() referenciava okT e pdT não declarados globalmente, gerando ReferenceError ao abrir a aba.',
    resolution: 'Definidos marcadores semânticos globais okT e pdT e mapa INV_MAP seguro.'
  },
  {
    area: 'JS / Extratos Bancários',
    issue: 'impB() e impPdf() chamavam bkDate, bkParse, bkPdfRead e pdfLines inexistentes, e Excel (.xlsx/.xls) era lido como texto.',
    resolution: 'Implementados bkDate, bkParse (OFX/CSV/TXT), bkXlsxRead (Excel via SheetJS), loadPdfJs, pdfLines e bkPdfRead.'
  },
  {
    area: 'JS / Solicitações',
    issue: 'Função async function delTicket(id) declarada duplicadamente dentro do .map() em subSolicitacoes().',
    resolution: 'Removida a declaração duplicada interna e mantida apenas a função de topo.'
  },
  {
    area: 'JS / Segurança e Aspas',
    issue: 'Interpolação direta de nomes, códigos e caminhos em onclick quebrava quando havia apóstrofo ou aspas simples.',
    resolution: 'Escape de aspas simples em E() e substituição por lookups em mapas em memória (CL, TAX_GUIDES, CLIENT_DOCS, HR_ITEMS, ATT_MAP, ACC_MAP).'
  },
  {
    area: 'JS / Inicialização Supabase',
    issue: 'supabase.createClient com URL placeholder lançava erro fatal impedindo a tela de login de renderizar.',
    resolution: 'Adicionada verificação HAS_CFG para exibir aviso claro caso config.js ainda não esteja configurado.'
  },
  {
    area: 'UX / Diálogos & Navegação',
    issue: 'Uso de window.alert/confirm/prompt bloqueáveis em iframe e 12 abas misturadas na ficha do cliente.',
    resolution: 'Adicionados toasts não bloqueantes, modal próprio acessível e separação visual entre Contabilidade e Portal do Cliente.'
  },
  {
    area: 'Layout / Tabelas e Formulários',
    issue: 'CNPJ, regime, contato e botões de ação quebravam em múltiplas linhas nas tabelas e o botão Cadastrar ficava isolado abaixo do formulário.',
    resolution: 'Container ampliado para 1320px, colunas críticas com white-space: nowrap (.nw e .td-actions), contato empilhado sem barra solta e grade alinhada (.form-cli).'
  },
  {
    area: 'UI / Abas e Barras de Rolagem',
    issue: 'Barras de rolagem nativas claras apareciam nas abas e na lateral da página no Windows, cortando a última aba.',
    resolution: 'Ativado color-scheme: dark com barras discretas escuras e quebra natural nas abas (.tabs flex-wrap) exibindo todas sem corte.'
  }
];

export default function App() {
  const [mode, setMode] = useState<ViewMode>('preview');
  const [source, setSource] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [previewUrl] = useState<string>(() => `/contaplena.html?v=${Date.now()}`);

  const fetchLatestHtml = async (): Promise<string> => {
    const res = await fetch(`/contaplena.html?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Falha ao carregar HTML');
    return res.text();
  };

  useEffect(() => {
    fetchLatestHtml()
      .then(txt => {
        setSource(txt);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, []);

  const handleDownload = async () => {
    let html = source;
    try {
      html = await fetchLatestHtml();
      setSource(html);
    } catch {
      // fallback to loaded source
    }
    if (!html) return;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'index.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    let html = source;
    try {
      html = await fetchLatestHtml();
      setSource(html);
    } catch {
      // fallback to loaded source
    }
    if (!html) return;
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0b110e] text-[#eef4ef]">
      <header className="flex items-center justify-between gap-8 px-6 py-3 border-b border-[#223129] bg-[#0e1511] shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="6" fill="#123724" stroke="#a9ff00" strokeWidth="1.5" />
            <path d="M7.5 16.5V7.5h5.2a3.3 3.3 0 0 1 0 6.6H9.8v2.4H7.5zm2.3-4.5h2.8a1.2 1.2 0 1 0 0-2.4H9.8V12z" fill="#a9ff00" />
          </svg>
          <span className="font-['Fraunces',Georgia,serif] text-lg font-bold tracking-tight text-[#f4f8f5]">
            ContaPlena
          </span>
        </div>

        <nav className="flex items-center gap-5 text-sm font-medium">
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1.5 py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'preview'
                ? 'border-[#a9ff00] text-[#a9ff00]'
                : 'border-transparent text-[#8c9a90] hover:text-[#eef4ef]'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Visualização</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('code')}
            className={`inline-flex items-center gap-1.5 py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'code'
                ? 'border-[#a9ff00] text-[#a9ff00]'
                : 'border-transparent text-[#8c9a90] hover:text-[#eef4ef]'
            }`}
          >
            <Code2 className="w-4 h-4" />
            <span>Código HTML</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('fixes')}
            className={`inline-flex items-center gap-1.5 py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'fixes'
                ? 'border-[#a9ff00] text-[#a9ff00]'
                : 'border-transparent text-[#8c9a90] hover:text-[#eef4ef]'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>Correções</span>
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            disabled={loading && !source}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-[#080d0a] bg-[#a9ff00] rounded-lg hover:brightness-105 disabled:opacity-45 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar index.html</span>
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-hidden">
        {mode === 'preview' && (
          <iframe
            src={previewUrl}
            title="ContaPlena — Visualização ao vivo"
            className="w-full h-full border-0 bg-[#0b110e]"
          />
        )}

        {mode === 'code' && (
          <div className="h-full overflow-auto max-w-6xl mx-auto px-6 py-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="font-['Fraunces',Georgia,serif] text-xl font-semibold text-[#eef4ef]">
                  HTML completo pronto para uso
                </h1>
                <p className="text-sm text-[#8c9a90]">
                  Salve como <code className="font-['JetBrains_Mono',monospace] text-xs bg-[#121b16] px-1.5 py-0.5 rounded">index.html</code> junto aos arquivos <code className="font-['JetBrains_Mono',monospace] text-xs bg-[#121b16] px-1.5 py-0.5 rounded">config.js</code> e <code className="font-['JetBrains_Mono',monospace] text-xs bg-[#121b16] px-1.5 py-0.5 rounded">termos.html</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                disabled={!source}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#e8f5ec] bg-[#185636] border border-white/10 rounded-lg hover:bg-[#1f6b44] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#a9ff00]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar código'}</span>
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 rounded-xl border border-[#223129] bg-[#0e1511] font-['JetBrains_Mono',monospace] text-xs leading-relaxed text-[#d7e3da] select-all">
              {loading ? 'Carregando código...' : source}
            </pre>
          </div>
        )}

        {mode === 'fixes' && (
          <div className="h-full overflow-auto max-w-5xl mx-auto px-6 py-8">
            <h1 className="font-['Fraunces',Georgia,serif] text-2xl font-semibold text-[#eef4ef] mb-1">
              Correções e melhorias aplicadas
            </h1>
            <p className="text-sm text-[#8c9a90] mb-6">
              Resumo técnico dos erros corrigidos e da reorganização estrutural do arquivo HTML.
            </p>
            <div className="border border-[#223129] rounded-xl bg-[#121b16] overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#0e1511] border-b border-[#223129] text-xs text-[#8c9a90]">
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Área</th>
                    <th className="py-3 px-4 font-semibold">Problema encontrado</th>
                    <th className="py-3 px-4 font-semibold">Correção implementada</th>
                  </tr>
                </thead>
                <tbody>
                  {FIX_LOG.map((item) => (
                    <tr key={item.area} className="border-b border-[#223129] last:border-b-0">
                      <td className="py-3 px-4 font-semibold text-[#a9ff00] whitespace-nowrap align-top">
                        {item.area}
                      </td>
                      <td className="py-3 px-4 text-[#d3dfd6] align-top">{item.issue}</td>
                      <td className="py-3 px-4 text-[#eef4ef] align-top">{item.resolution}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
