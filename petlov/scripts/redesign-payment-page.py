from pathlib import Path
p=Path("/Users/mahjesty/Projects/petlov/frontend/src/pages/AccountPages.tsx")
s=p.read_text()
start=s.index("export function PaymentStatusPage() {")
end=s.index("\nexport function MessagesPage()", start)
new=r"""export function PaymentStatusPage() {
  const { id = '' } = useParams();
  const [copied, setCopied] = useState(false);
  const payment = useQuery({
    queryKey: ['payment', id],
    queryFn: () => api<{ status: string; amount: string; currency: string; sandbox: boolean; quote: { crypto_amount: string; asset_code: string; network_code: string; pay_address: string; qrCode?: string; rate: string } | null }>(`/payments/${id}`),
    refetchInterval: (query) => query.state.data?.status === 'confirmed' ? false : 5000,
  });
  if (payment.isLoading) return <SectionLoader label="Preparing your payment details" />;
  if (!payment.data) return <p className="error">That payment could not be found.</p>;
  const quote = payment.data.quote;
  const confirmed = payment.data.status === 'confirmed';
  return (
    <div className="payment-page">
      <header className="payment-page-heading"><span className="animal-profile-eyebrow">PETLOV SECURE CHECKOUT</span><h1 className="page-title">Complete your payment</h1><p>Use the payment details below. Your status refreshes automatically while we wait for confirmation.</p></header>
      <div className="payment-page-layout">
        <section className="payment-instructions-card">
          <div className="payment-status-row"><div><span className="animal-profile-eyebrow">PAYMENT STATUS</span><h2>{confirmed ? 'Payment received' : 'Awaiting payment'}</h2></div><Status value={payment.data.status} /></div>
          <div className="payment-amount-panel"><span>Amount due</span><strong><Price amount={payment.data.amount} currency={payment.data.currency} /></strong></div>
          {payment.data.sandbox ? <p className="payment-sandbox-note"><strong>Sandbox test:</strong> this is a test payment. No real funds will be transferred.</p> : null}
          {quote ? <>
            <div className="payment-send-amount"><span>Send exactly</span><strong>{quote.crypto_amount} {quote.asset_code}</strong><small>Network: {quote.network_code}</small></div>
            {quote.qrCode ? <div className="payment-qr-panel"><img className="qr" alt="Payment QR code" src={quote.qrCode} /><span>Scan with your wallet</span></div> : null}
            <div className="payment-address-panel"><span>Receiving address</span><code>{quote.pay_address}</code><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(quote.pay_address); setCopied(true); } catch { setCopied(false); } }}>{copied ? 'Copied' : 'Copy address'}</button></div>
            <p className="payment-rate-note">Quoted rate: {quote.rate} USD per unit. Send the exact amount using the selected network.</p>
          </> : <p className="payment-wait-note">Payment details are not available yet. Refresh shortly or return to your account.</p>}
          {confirmed ? <div className="payment-confirmed-note"><strong>Payment confirmed.</strong><span>The payment provider has confirmed receipt. Animal ownership and handover are handled as separate steps.</span></div> : <p className="payment-refresh-note">This page checks for payment updates every five seconds. Keep it open until your wallet transfer has been detected.</p>}
        </section>
        <aside className="payment-help-card"><span className="animal-profile-eyebrow">BEFORE YOU SEND</span><h2>Payment checklist</h2><ul><li>Check the cryptocurrency and network carefully.</li><li>Send the exact amount shown above.</li><li>Do not send funds to a different address.</li><li>Keep your transaction reference until the status updates.</li></ul><Link to="/account">Go to your account</Link></aside>
      </div>
    </div>
  );
}
"""
p.write_text(s[:start]+new+s[end:])
css=Path("/Users/mahjesty/Projects/petlov/frontend/src/styles/global.css")
css.write_text(css.read_text()+r"""

/* Secure payment instructions */
.payment-page{max-width:1120px;margin:0 auto;padding:clamp(28px,5vw,60px) 0 90px;color:#203e53}
.payment-page-heading{margin-bottom:28px}.payment-page-heading h1{margin:8px 0;font-size:clamp(34px,4.5vw,52px);letter-spacing:-.055em}.payment-page-heading>p{color:#708797;font-size:14px;line-height:1.7;max-width:60ch}
.payment-page-layout{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,.7fr);gap:20px;align-items:start}
.payment-instructions-card,.payment-help-card{padding:clamp(20px,3vw,32px);border:1px solid #dce7ee;border-radius:16px;background:#fff;box-shadow:0 14px 40px #34556e0b}
.payment-status-row{display:flex;justify-content:space-between;align-items:center;gap:12px}.payment-status-row h2{margin:5px 0 0;font-size:23px;letter-spacing:-.04em}
.payment-amount-panel{display:flex;justify-content:space-between;align-items:center;gap:14px;margin:20px 0;padding:17px;border-radius:11px;background:#edf4f8}.payment-amount-panel span,.payment-send-amount>span{color:#708797;font-size:12px}.payment-amount-panel strong{font-size:20px}
.payment-sandbox-note,.payment-rate-note,.payment-refresh-note,.payment-wait-note{color:#6c8291;font-size:12px;line-height:1.7}.payment-sandbox-note{padding:12px;border-radius:9px;background:#fff6e9;color:#8a642e}
.payment-send-amount{display:grid;gap:5px;padding:20px 0;border-bottom:1px solid #e3ebf0}.payment-send-amount strong{font-size:clamp(24px,3vw,34px);letter-spacing:-.04em;overflow-wrap:anywhere}.payment-send-amount small{color:#718797;font-size:11px}
.payment-qr-panel{display:flex;align-items:center;gap:18px;padding:20px 0}.payment-qr-panel img{width:150px;height:150px;object-fit:contain;padding:8px;border:1px solid #e1eaf0;border-radius:10px}.payment-qr-panel span{font-size:12px;color:#708797}
.payment-address-panel{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:9px;align-items:center;padding:15px;border:1px solid #dce7ee;border-radius:10px}.payment-address-panel>span{grid-column:1/-1;color:#718797;font-size:11px}.payment-address-panel code{font-size:11px;overflow-wrap:anywhere;color:#29495d}.payment-address-panel button{padding:8px 11px;border:1px solid #cbdde7;border-radius:8px;background:#f6fafc;color:#365c73;font-size:11px;font-weight:750;cursor:pointer}
.payment-confirmed-note{display:grid;gap:5px;margin-top:20px;padding:14px;border-radius:10px;background:#eaf5ee;color:#286b48;font-size:12px;line-height:1.6}.payment-refresh-note{margin-top:18px}
.payment-help-card h2{margin:8px 0 12px;font-size:20px}.payment-help-card ul{padding-left:18px;color:#6a8090;font-size:12px;line-height:1.8}.payment-help-card a{display:inline-block;margin-top:10px;color:#365c73;font-size:12px;font-weight:750;text-decoration:none}
@media(max-width:760px){.payment-page{width:calc(100% - 28px)}.payment-page-layout{grid-template-columns:1fr}.payment-help-card{order:2}.payment-qr-panel{align-items:flex-start}.payment-qr-panel img{width:126px;height:126px}}
""")