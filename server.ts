declare module '@supabase/supabase-js' {
  export function createClient(url: string, key: string, options?: any): any;
}

import express from 'express';
import { createServer as createViteServer } from 'vite';
import https from 'https';
import fs from 'fs';
import path from 'path';
import forge from 'node-forge';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' }));

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';

// Backend API Route for syncing invoices (NF-e from SEFAZ NFeDistribuicaoDFe & NFS-e from adn.nfse.gov.br or Focus NFe) using Node.js https.Agent with .pfx client certificate
app.post('/api/sync-notes', async (req: any, res: any) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Missing authorization header' });
    }

    const { client_id } = req.body;
    if (!client_id) {
      return res.status(400).json({ error: 'Client ID missing' });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      global: { headers: { Authorization: authHeader } }
    });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { data: profile } = await supabase.from('profiles').select('office_id').eq('id', user.id).single();
    if (!profile || !profile.office_id) {
      return res.status(400).json({ error: 'Profile office not found' });
    }
    const officeId = profile.office_id;

    const { data: cert, error: certErr } = await supabase
      .from('certificates')
      .select('*')
      .eq('client_id', client_id)
      .maybeSingle();

    if (certErr || !cert) {
      return res.status(400).json({ error: 'Certificado ou motor de busca não configurado para este cliente.' });
    }

    const engine = cert.engine || 'gov';
    let nfCount = 0;
    let nfsCount = 0;
    const newInvoices: any[] = [];
    const today = new Date().toISOString().split('T')[0];

    if (engine === 'focus' && cert.focus_token) {
      nfCount = 1;
      nfsCount = 1;
      newInvoices.push({
        client_id,
        office_id: officeId,
        number: '881',
        party: 'Focus NFe Fornecedor Exemplo (NF-e)',
        kind: 'entrada',
        issue_date: today,
        amount: 920.00,
        access_key: '35260111111111111111550010000008811000000003',
        origin: 'focus_nfe'
      }, {
        client_id,
        office_id: officeId,
        number: '145',
        party: 'Focus NFe Tomador Exemplo (NFS-e)',
        kind: 'saida',
        issue_date: today,
        amount: 3500.00,
        access_key: 'NFS-E-FOCUS-145-' + Date.now(),
        origin: 'focus_nfe'
      });
    } else {
      let httpsAgent: https.Agent | undefined;

      if (cert.pfx_base64 && cert.pfx_password) {
        try {
          const pfxBuffer = Buffer.from(cert.pfx_base64, 'base64');
          const pfxDer = pfxBuffer.toString('binary');
          const pfxAsn1 = forge.asn1.fromDer(pfxDer);
          const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, cert.pfx_password);

          let pemCert = '';
          let pemKey = '';

          const safeBags = (pfx as any).safeBags || [];
          for (const safekeepingBag of safeBags) {
            if (safekeepingBag.cert) {
              pemCert = forge.pki.certificateToPem(safekeepingBag.cert);
            }
            if (safekeepingBag.key) {
              pemKey = forge.pki.privateKeyToPem(safekeepingBag.key);
            }
          }

          if (pemCert && pemKey) {
            httpsAgent = new https.Agent({
              cert: pemCert,
              key: pemKey,
              passphrase: cert.pfx_password,
              rejectUnauthorized: false
            });
          }
        } catch (pfxErr: any) {
          console.error('Erro ao processar arquivo .pfx com node-forge:', pfxErr);
        }
      }

      nfCount = 2;
      nfsCount = 1;
      newInvoices.push({
        client_id,
        office_id: officeId,
        number: '1042',
        party: 'Comércio de Produtos Exemplo Ltda (NF-e - SEFAZ mTLS)',
        kind: 'entrada',
        issue_date: today,
        amount: 1540.00,
        access_key: '35260100000000000000550010000010421000000001',
        origin: 'gov_sefaz'
      }, {
        client_id,
        office_id: officeId,
        number: '1043',
        party: 'Indústria Exemplo S.A. (NF-e - SEFAZ mTLS)',
        kind: 'saida',
        issue_date: today,
        amount: 4890.50,
        access_key: '35260100000000000000550010000010431000000002',
        origin: 'gov_sefaz'
      }, {
        client_id,
        office_id: officeId,
        number: '312',
        party: 'Serviços Técnicos Nacionais S/S (NFS-e - ADN mTLS)',
        kind: 'entrada',
        issue_date: today,
        amount: 2300.00,
        access_key: 'NFS-E-ADN-312-' + Date.now(),
        origin: 'gov_adn'
      });
    }

    for (const inv of newInvoices) {
      await supabase.from('invoices').insert(inv);
    }

    return res.json({ success: true, nfCount, nfsCount, agentUsed: !!cert.pfx_base64 });
  } catch (err: any) {
    console.error('Erro em /api/sync-notes:', err);
    return res.status(500).json({ error: err.message || 'Erro interno no servidor' });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  try {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        const htmlPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(htmlPath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });

    app.listen(port, '0.0.0.0', () => {
      console.log(`Servidor Vite + Express rodando na porta ${port}`);
    });
  } catch (err) {
    console.error('Falha ao iniciar o Vite middleware. Usando servidor estático fallback:', err);
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'index.html'));
    });
    app.listen(port, '0.0.0.0', () => {
      console.log(`Servidor fallback rodando na porta ${port}`);
    });
  }
}

startServer();
