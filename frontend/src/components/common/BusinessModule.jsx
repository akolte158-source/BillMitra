import { useEffect, useState } from "react";
import { apiFetch, API_BASE } from "../../services/api.js";
import { formatRupees } from "../../utils/format.js";
import TransactionEditor from "../sales/TransactionEditor.jsx";
import InvoicePreview from "../invoice/InvoicePreview.jsx";

const emptyTransactionDraft = () => ({
    contactId: "", date: new Date().toISOString().slice(0, 10), invoiceNumber: "",
    billingAddress: "", deliveryAddress: "", deliveryStatus: "pending",
    paymentMethod: "cash", paidAmount: "0", paidPaise: null, notes: "",
    items: [{ productId: "", quantity: "1", unitPrice: "", discount: "0", gstRate: "0" }],
});
async function responseJson(response) {
    const body = await response.json();
    if (!response.ok)
        throw new Error(body.error ?? "The request could not be completed.");
    return body;
}
function formatDate(value) {
    const date = new Date(Number(value));
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN");
}
export function BusinessModule({ page, token, search, onToast, onBusinessName, }) {
    const [records, setRecords] = useState([]);
    const [products, setProducts] = useState([]);
    const [contacts, setContacts] = useState([]);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [editorType, setEditorType] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const [draft, setDraft] = useState(emptyTransactionDraft);
    const [contactEditor, setContactEditor] = useState(null);
    const [contactHistory, setContactHistory] = useState(null);
    const [userEditor, setUserEditor] = useState(null);
    const [paymentTarget, setPaymentTarget] = useState(null);
    const [invoice, setInvoice] = useState(null);
    const [printWhenReady, setPrintWhenReady] = useState(false);
    const [profile, setProfile] = useState({ name: "", address: "", phone: "", email: "", gstin: "" });
    const isTransactions = page === "Sales" || page === "Purchase";
    const transactionType = page === "Purchase" ? "purchases" : "sales";
    const isContacts = page === "Customers" || page === "Suppliers";
    const contactType = page === "Suppliers" ? "suppliers" : "customers";
    const visibleRecords = records.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
    const reload = async () => {
        if (!token) {
            setRecords([]);
            return;
        }
        setError("");
        try {
            const path = isTransactions ? `/transactions/${transactionType}`
                : page === "Invoices" ? "/transactions/invoices"
                    : page === "Payments" ? "/transactions/payments"
                        : isContacts ? `/contacts/${contactType}` : "/users";
            const result = await responseJson(await apiFetch(`${API_BASE}${path}`));
            setRecords(result.records ?? []);
            if (isTransactions) {
                const [productResult, contactResult] = await Promise.all([
                    apiFetch(`${API_BASE}/products`).then((response) => responseJson(response)),
                    apiFetch(`${API_BASE}/contacts/${transactionType === "sales" ? "customers" : "suppliers"}`).then((response) => responseJson(response)),
                ]);
                setProducts((productResult.records ?? []).filter((item) => item.active === 1 || item.active === true));
                setContacts((contactResult.records ?? []).filter((item) => item.active === 1 || item.active === true));
            }
            if (page === "Invoices") {
                const profileResult = await responseJson(await apiFetch(`${API_BASE}/business/profile`));
                const business = profileResult.business ?? {};
                setProfile({
                    name: String(business.name ?? ""), address: String(business.address ?? ""),
                    phone: String(business.phone ?? ""), email: String(business.email ?? ""),
                    gstin: String(business.gstin ?? ""),
                });
                onBusinessName(String(business.name ?? ""));
            }
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load business records.");
        }
    };
    useEffect(() => {
        void reload();
    }, [page, token]);
    useEffect(() => {
        if (!printWhenReady || !invoice)
            return;
        const timer = window.setTimeout(() => {
            window.print();
            setPrintWhenReady(false);
        }, 100);
        return () => window.clearTimeout(timer);
    }, [invoice, printWhenReady]);
    const loadInvoice = async (id, print = false) => {
        setBusy(true);
        setError("");
        try {
            const result = await responseJson(await apiFetch(`${API_BASE}/transactions/invoices/${encodeURIComponent(id)}`));
            setInvoice(result);
            setPrintWhenReady(print);
            return result;
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load this invoice.");
            return null;
        }
        finally {
            setBusy(false);
        }
    };
    const openNewTransaction = () => {
        setEditingId(null);
        setDraft(emptyTransactionDraft());
        setEditorType(transactionType);
        setError("");
    };
    const editTransaction = async (type, id) => {
        setBusy(true);
        setError("");
        try {
            const result = await responseJson(await apiFetch(`${API_BASE}/transactions/${type}/${encodeURIComponent(id)}`));
            const transaction = result.transaction;
            setEditingId(id);
            setDraft({
                contactId: String(transaction.customer_id ?? transaction.supplier_id ?? ""),
                date: new Date(Number(transaction.transaction_date)).toISOString().slice(0, 10),
                invoiceNumber: String(type === "sales" ? transaction.sale_number : transaction.purchase_number),
                billingAddress: String(transaction.billing_address ?? transaction.supplier_address ?? ""),
                deliveryAddress: String(transaction.delivery_address ?? ""),
                deliveryStatus: String(transaction.delivery_status ?? "pending"),
                paymentMethod: String(transaction.payment_method ?? "cash"),
                paidAmount: (Number(transaction.paid_paise ?? 0) / 100).toFixed(2),
                paidPaise: Number(transaction.paid_paise ?? 0),
                notes: String(transaction.notes ?? ""),
                items: result.items.map((item) => ({
                    productId: String(item.product_id),
                    quantity: String(item.quantity),
                    unitPrice: (Number(item.unit_price_paise) / 100).toFixed(2),
                    discount: (Number(item.discount_paise ?? 0) / 100).toFixed(2),
                    gstRate: String(item.gst_rate ?? 0),
                })),
            });
            setEditorType(type);
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load transaction for editing.");
        }
        finally {
            setBusy(false);
        }
    };
    const saveTransaction = async (event) => {
        event.preventDefault();
        if (!editorType)
            return;
        setBusy(true);
        setError("");
        const payload = {
            contactId: draft.contactId,
            date: draft.date,
            invoiceNumber: draft.invoiceNumber || undefined,
            billingAddress: draft.billingAddress,
            deliveryAddress: draft.deliveryAddress,
            deliveryStatus: draft.deliveryStatus,
            paymentMethod: draft.paymentMethod,
            ...(draft.paidPaise === null ? { paidAmount: draft.paidAmount } : { paidPaise: draft.paidPaise }),
            notes: draft.notes,
            items: draft.items.map((item) => ({
                productId: item.productId,
                quantity: Number(item.quantity),
                unitPrice: item.unitPrice,
                discount: item.discount,
                gstRate: Number(item.gstRate),
            })),
        };
        try {
            const response = await apiFetch(`${API_BASE}/transactions/${editorType}${editingId ? `/${encodeURIComponent(editingId)}` : ""}`, {
                method: editingId ? "PUT" : "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(!editingId ? { "Idempotency-Key": crypto.randomUUID() } : {}),
                },
                body: JSON.stringify(payload),
            });
            await responseJson(response);
            setEditorType(null);
            onToast(editingId ? "Transaction updated" : "Transaction and invoice saved");
            await reload();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save this transaction.");
        }
        finally {
            setBusy(false);
        }
    };
    const recordPayment = async (event) => {
        event.preventDefault();
        if (!paymentTarget)
            return;
        const form = new FormData(event.currentTarget);
        const type = String(paymentTarget.invoice_type) === "purchases" ? "purchases" : "sales";
        const id = String(type === "sales" ? paymentTarget.sale_id : paymentTarget.purchase_id);
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/transactions/${type}/${encodeURIComponent(id)}/payments`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
                body: JSON.stringify({
                    amount: form.get("amount"),
                    paymentMethod: form.get("paymentMethod"),
                    reference: form.get("reference"),
                }),
            }));
            setPaymentTarget(null);
            onToast("Payment recorded");
            await reload();
            if (invoice?.invoice.id === paymentTarget.id)
                await loadInvoice(String(paymentTarget.id));
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not record payment.");
        }
        finally {
            setBusy(false);
        }
    };
    const openInvoiceFromRow = async (row, print = false) => {
        await loadInvoice(String(row.id), print);
    };
    const deleteInvoice = async (row) => {
        if (!window.confirm(`Void invoice ${String(row.invoice_number)}? Stock will be reversed and an audit record retained.`))
            return;
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/transactions/invoices/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
            onToast("Invoice voided");
            await reload();
            if (invoice?.invoice.id === row.id)
                setInvoice(null);
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not void this invoice.");
        }
        finally {
            setBusy(false);
        }
    };
    const saveContact = async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const id = typeof contactEditor?.id === "string" ? contactEditor.id : null;
        const payload = Object.fromEntries(form.entries());
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/contacts/${contactType}${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }));
            setContactEditor(null);
            onToast(id ? "Contact updated" : "Contact added");
            await reload();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save contact.");
        }
        finally {
            setBusy(false);
        }
    };
    const deleteContact = async (row) => {
        if (!window.confirm(`Deactivate ${String(row.name)}? Historical invoices will remain available.`))
            return;
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/contacts/${contactType}/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
            onToast("Contact deactivated");
            await reload();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not deactivate this contact.");
        }
        finally {
            setBusy(false);
        }
    };
    const openContactHistory = async (row) => {
        setBusy(true);
        setError("");
        try {
            const result = await responseJson(await apiFetch(`${API_BASE}/contacts/${contactType}/${encodeURIComponent(String(row.id))}/history`));
            setContactHistory({ name: String(row.name), records: result.records ?? [] });
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load contact transaction history.");
        }
        finally {
            setBusy(false);
        }
    };
    const saveUser = async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const id = typeof userEditor?.id === "string" ? userEditor.id : null;
        const payload = Object.fromEntries(form.entries());
        if (id && !payload.password)
            delete payload.password;
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/users${id ? `/${encodeURIComponent(id)}` : ""}`, {
                method: id ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            }));
            setUserEditor(null);
            onToast(id ? "User updated" : "User created");
            await reload();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save user.");
        }
        finally {
            setBusy(false);
        }
    };
    const deactivateUser = async (row) => {
        if (!window.confirm(`Deactivate ${String(row.name)} and revoke their active sessions?`))
            return;
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/users/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
            onToast("User deactivated");
            await reload();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not deactivate this user.");
        }
        finally {
            setBusy(false);
        }
    };
    const saveBusiness = async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const payload = Object.fromEntries(form.entries());
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/business/profile`, {
                method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
            }));
            setProfile({
                name: String(payload.name ?? ""), address: String(payload.address ?? ""),
                phone: String(payload.phone ?? ""), email: String(payload.email ?? ""), gstin: String(payload.gstin ?? ""),
            });
            onBusinessName(String(payload.name ?? ""));
            onToast("Business invoice details saved");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save business details.");
        }
        finally {
            setBusy(false);
        }
    };
    const uploadBusinessLogo = async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
            await responseJson(await apiFetch(`${API_BASE}/business/logo`, { method: "POST", body: form }));
            onToast("Business logo saved");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not upload business logo.");
        }
        finally {
            setBusy(false);
        }
    };
    const launchRazorpay = async () => {
        if (!invoice)
            return;
        setBusy(true);
        setError("");
        try {
            const order = await responseJson(await apiFetch(`${API_BASE}/payments/orders`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
                body: JSON.stringify({ invoiceId: invoice.invoice.id }),
            }));
            await loadRazorpayScript();
            const Razorpay = window.Razorpay;
            if (!Razorpay)
                throw new Error("Razorpay Checkout is unavailable after loading.");
            const checkout = new Razorpay({
                key: order.keyId,
                order_id: order.orderId,
                amount: order.amountPaise,
                currency: "INR",
                name: profile.name || "BillMitra",
                description: `Invoice ${String(invoice.invoice.invoice_number ?? "")}`,
                handler: async (result) => {
                    try {
                        await responseJson(await apiFetch(`${API_BASE}/payments/verify`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(result),
                        }));
                        onToast("Payment verified by the server");
                        await loadInvoice(String(invoice.invoice.id));
                        await reload();
                    }
                    catch (cause) {
                        setError(cause instanceof Error ? cause.message : "Payment verification failed.");
                    }
                },
            });
            checkout.open();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Razorpay checkout could not be started.");
        }
        finally {
            setBusy(false);
        }
    };
    const downloadInvoicePdf = async (invoiceData = invoice) => {
        if (!invoiceData)
            return;
        const { jsPDF } = await import("jspdf");
        const doc = new jsPDF();
        const data = invoiceData.invoice;
        const type = String(data.invoice_type) === "purchases" ? "PURCHASE BILL" : "TAX INVOICE";
        let y = 18;
        try {
            const logoResponse = await apiFetch(`${API_BASE}/business/logo`);
            if (logoResponse.ok) {
                const logoBlob = await logoResponse.blob();
                const bitmap = await createImageBitmap(logoBlob);
                const canvas = document.createElement("canvas");
                canvas.width = bitmap.width;
                canvas.height = bitmap.height;
                canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
                doc.addImage(canvas.toDataURL("image/png"), "PNG", 14, y, 24, 18);
                y += 22;
            }
        }
        catch {
            setError("Invoice PDF was created without the configured business logo.");
        }
        const text = (value) => String(value ?? "—").replace(/[^\x20-\x7E]/g, " ");
        const line = (value, size = 10) => {
            doc.setFontSize(size);
            const wrapped = doc.splitTextToSize(value, 180);
            if (y + wrapped.length * 5 > 275) {
                doc.addPage();
                y = 18;
            }
            doc.text(wrapped, 14, y);
            y += wrapped.length * 5 + 2;
        };
        line(text(data.business_name), 18);
        line(text(data.business_address));
        line([data.business_phone, data.business_email, data.business_gstin].filter(Boolean).map(text).join(" · "));
        y += 3;
        line(type, 14);
        line(`Invoice: ${text(data.invoice_number)}    Date: ${formatDate(data.invoice_date)}`);
        const contactName = data.invoice_type === "purchases" ? data.supplier_name : data.customer_name;
        const contactAddress = data.invoice_type === "purchases" ? data.supplier_address : data.customer_address;
        line(`Bill to: ${text(contactName)}`);
        line(text(contactAddress));
        y += 3;
        line("Item                          Qty       Rate          GST       Total", 10);
        doc.line(14, y - 2, 196, y - 2);
        for (const item of invoiceData.items) {
            line(`${text(item.product_name)}   ${text(item.quantity)} ${text(item.unit)}   INR ${(Number(item.unit_price_paise) / 100).toFixed(2)}   ${Number(item.gst_rate ?? 0)}%   INR ${(Number(item.total_paise) / 100).toFixed(2)}`);
        }
        y += 3;
        line(`Grand total: INR ${(Number(data.total_paise) / 100).toFixed(2)}`, 12);
        line(`Paid: INR ${(Number(data.paid_paise) / 100).toFixed(2)}    Due: INR ${(Number(data.balance_paise) / 100).toFixed(2)}`);
        line(`Payment status: ${text(data.status)}`);
        if (data.notes)
            line(`Notes: ${text(data.notes)}`);
        y = Math.max(y + 12, 250);
        if (y > 275) {
            doc.addPage();
            y = 25;
        }
        doc.line(135, y, 196, y);
        line("Authorized signature");
        doc.save(`${text(data.invoice_number).replace(/[^A-Za-z0-9_-]/g, "_") || "invoice"}.pdf`);
    };
    const addDraftLine = () => setDraft((current) => ({
        ...current,
        items: [...current.items, { productId: "", quantity: "1", unitPrice: "", discount: "0", gstRate: "0" }],
    }));
    const updateDraftLine = (index, patch) => setDraft((current) => ({
        ...current,
        items: current.items.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line),
    }));
    const draftTotal = draft.items.reduce((total, item) => {
        const price = Math.round(Number(item.unitPrice || 0) * 100);
        const quantity = Number(item.quantity || 0);
        const discount = Math.round(Number(item.discount || 0) * 100);
        const taxable = Math.max(0, price * quantity - discount);
        return total + Math.round(taxable * (1 + Number(item.gstRate || 0) / 100));
    }, 0);
    if (!token)
        return <div className="notice">Sign in to manage live business records. No sample transactions are displayed.</div>;
    return (<div className="business-module">
      {error && <div className="notice" role="alert">{error}</div>}
      {isTransactions ? (<>
          <div className="heading"><div><h1>{page} Management</h1><p>Post and review stock-linked business transactions.</p></div><button className="primary" onClick={openNewTransaction}>+ Add {page}</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Bill No.</th><th>Date</th><th>{page === "Sales" ? "Customer" : "Supplier"}</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.invoice_number ?? "—")}</td><td>{formatDate(row.transaction_date)}</td><td>{String(row.contact_name ?? "—")}</td>
              <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_total_paise ?? row.paid_paise ?? 0))}</td>
              <td>{formatRupees(Number(row.balance_paise ?? 0))}</td><td><span className={`product-status ${row.status === "void" ? "inactive" : "active"}`}>{String(row.payment_status ?? row.status ?? "—")}</span></td>
              <td><div className="record-actions"><button disabled={!row.invoice_id} onClick={() => void openInvoiceFromRow({ id: row.invoice_id })}>View bill</button><button disabled={row.status === "void"} onClick={() => void editTransaction(transactionType, String(row.id))}>Edit</button><button disabled={row.status === "void"} className="delete-action" onClick={() => void deleteInvoice({ id: row.invoice_id, invoice_number: row.invoice_number })}>Void</button></div></td>
            </tr>) : <tr><td className="empty-table" colSpan={8}>No {page.toLowerCase()} transactions found.</td></tr>}
          </tbody></table></section>
        </>) : isContacts ? (<>
          <div className="heading"><div><h1>{page}</h1><p>Maintain contact details and transaction balances.</p></div><button className="primary" onClick={() => setContactEditor({})}>+ Add {page === "Customers" ? "Customer" : "Supplier"}</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>GSTIN</th><th>{page === "Customers" ? "Total Sales" : "Total Purchases"}</th><th>Pending Balance</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.phone ?? "—")}</td><td>{String(row.email ?? "—")}</td><td>{String(row.gstin ?? "—")}</td>
              <td>{formatRupees(Number(page === "Customers" ? row.total_sales_paise ?? 0 : row.total_purchases_paise ?? 0))}</td>
              <td>{formatRupees(Number(row.pending_balance_paise ?? 0))}</td>
              <td><div className="record-actions"><button onClick={() => void openContactHistory(row)}>History</button><button onClick={() => setContactEditor(row)}>Edit</button><button className="delete-action" onClick={() => void deleteContact(row)}>Delete</button></div></td>
            </tr>) : <tr><td className="empty-table" colSpan={7}>No {page.toLowerCase()} records found.</td></tr>}
          </tbody></table></section>
        </>) : page === "Users" ? (<>
          <div className="heading"><div><h1>User Management</h1><p>Manage role-based business access. Deactivation revokes active sessions.</p></div><button className="primary" onClick={() => setUserEditor({})}>+ Add User</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.email)}</td><td>{String(row.phone ?? "—")}</td><td>{String(row.role)}</td>
              <td>{row.active ? "Active" : "Inactive"}</td><td><div className="record-actions"><button onClick={() => setUserEditor(row)}>Edit</button>{row.role !== "owner" && row.active ? <button className="delete-action" onClick={() => void deactivateUser(row)}>Deactivate</button> : null}</div></td>
            </tr>) : <tr><td className="empty-table" colSpan={6}>No users are available to manage.</td></tr>}
          </tbody></table></section>
        </>) : page === "Invoices" ? (<>
          <div className="heading"><div><h1>Bills &amp; Invoices</h1><p>Business invoice history, preview, print, PDF and payments.</p></div></div>
          <form className="business-profile-form" onSubmit={saveBusiness}>
            <h2>Invoice business details</h2><div className="business-profile-grid">
              <label>Business name<input name="name" required maxLength={160} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })}/></label>
              <label>Phone<input name="phone" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })}/></label>
              <label>Email<input name="email" type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })}/></label>
              <label>GSTIN<input name="gstin" value={profile.gstin} onChange={(event) => setProfile({ ...profile, gstin: event.target.value })}/></label>
              <label className="profile-address">Address<textarea name="address" rows={2} value={profile.address} onChange={(event) => setProfile({ ...profile, address: event.target.value })}/></label>
            </div><button className="primary" disabled={busy}>Save invoice details</button>
          </form>
          <form className="business-logo-form" onSubmit={uploadBusinessLogo}><label>Business logo (JPEG/PNG/WebP, up to 2 MB)<input name="logo" type="file" accept="image/jpeg,image/png,image/webp" required/></label><button disabled={busy}>Upload logo</button></form>
          <section className="data-panel responsive-table"><table><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th>Customer / Supplier</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.invoice_number)}</td><td>{formatDate(row.invoice_date)}</td><td>{String(row.invoice_type)}</td><td>{String(row.contact_name ?? "—")}</td>
              <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_paise ?? 0))}</td><td>{formatRupees(Number(row.balance_paise ?? 0))}</td>
              <td>{String(row.status)}</td><td><div className="record-actions">
                <button onClick={() => void openInvoiceFromRow(row)}>View</button><button onClick={() => void openInvoiceFromRow(row, true)}>Print</button>
                <button onClick={() => void loadInvoice(String(row.id)).then((result) => result ? downloadInvoicePdf(result) : undefined).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not generate invoice PDF."))}>PDF</button>
                {row.status !== "void" && <button onClick={() => setPaymentTarget(row)} disabled={Number(row.balance_paise ?? 0) <= 0}>Payment</button>}
                {row.status !== "void" && <button onClick={() => {
                        const type = row.invoice_type === "purchases" ? "purchases" : "sales";
                        const transactionId = type === "sales" ? row.sale_id : row.purchase_id;
                        if (transactionId)
                            void editTransaction(type, String(transactionId));
                    }}>Edit</button>}
                {row.status !== "void" && <button className="delete-action" onClick={() => void deleteInvoice(row)}>Delete</button>}
              </div></td>
            </tr>) : <tr><td className="empty-table" colSpan={9}>No invoices have been generated yet.</td></tr>}
          </tbody></table></section>
        </>) : (<>
          <div className="heading"><div><h1>Payment History</h1><p>Manual business payments recorded against invoices.</p></div></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Invoice</th><th>Type</th><th>Date</th><th>Amount</th><th>Method</th><th>Reference</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}><td>{String(row.invoice_number ?? "—")}</td><td>{String(row.transaction_type ?? "—")}</td><td>{formatDate(row.created_at)}</td><td>{formatRupees(Number(row.amount_paise ?? 0))}</td><td>{String(row.payment_method ?? "—")}</td><td>{String(row.reference ?? "—")}</td></tr>) : <tr><td className="empty-table" colSpan={6}>No recorded payments found.</td></tr>}
          </tbody></table></section>
        </>)}

      <TransactionEditor
        editorType={editorType}
        editingId={editingId}
        setEditorType={setEditorType}
        draft={draft}
        setDraft={setDraft}
        contacts={contacts}
        products={products}
        updateDraftLine={updateDraftLine}
        addDraftLine={addDraftLine}
        draftTotal={draftTotal}
        error={error}
        busy={busy}
        onSubmit={saveTransaction}
        formatRupees={formatRupees}
      />

      {contactEditor && <div className="overlay"><form className="modal contact-form" onSubmit={saveContact}>
        <h2>{contactEditor.id ? "Edit" : "Add"} {contactType === "customers" ? "Customer" : "Supplier"}</h2>
        <label>Name<input name="name" required maxLength={160} defaultValue={String(contactEditor.name ?? "")}/></label>
        <label>Mobile number<input name="phone" maxLength={40} defaultValue={String(contactEditor.phone ?? "")}/></label>
        <label>Email<input name="email" type="email" maxLength={254} defaultValue={String(contactEditor.email ?? "")}/></label>
        <label>GSTIN<input name="gstin" maxLength={32} defaultValue={String(contactEditor.gstin ?? "")}/></label>
        <label>Address<textarea name="address" rows={2} defaultValue={String(contactEditor.address ?? "")}/></label>
        <label>City<input name="city" defaultValue={String(contactEditor.city ?? "")}/></label><label>State<input name="state" defaultValue={String(contactEditor.state ?? "")}/></label>
        <div className="modal-actions"><button type="button" onClick={() => setContactEditor(null)}>Cancel</button><button className="primary" disabled={busy}>Save Contact</button></div>
      </form></div>}

      {contactHistory && <div className="overlay"><section className="modal contact-history-modal">
        <h2>Transaction history · {contactHistory.name}</h2>
        <div className="responsive-table"><table><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
          {contactHistory.records.length ? contactHistory.records.map((row) => <tr key={String(row.id)}>
            <td>{String(row.invoice_number)}</td><td>{formatDate(row.invoice_date)}</td><td>{String(row.invoice_type)}</td>
            <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_paise ?? 0))}</td>
            <td>{formatRupees(Number(row.balance_paise ?? 0))}</td><td>{String(row.status)}</td>
            <td><button onClick={() => void loadInvoice(String(row.id))}>View bill</button></td>
          </tr>) : <tr><td className="empty-table" colSpan={8}>No invoices recorded for this contact.</td></tr>}
        </tbody></table></div>
        <div className="modal-actions"><button className="primary" onClick={() => setContactHistory(null)}>Close</button></div>
      </section></div>}

      {userEditor && <div className="overlay"><form className="modal contact-form" onSubmit={saveUser}>
        <h2>{userEditor.id ? "Edit User" : "Add User"}</h2>
        <label>Full name<input name="name" required maxLength={160} defaultValue={String(userEditor.name ?? "")}/></label>
        <label>Email<input name="email" type="email" required maxLength={254} defaultValue={String(userEditor.email ?? "")}/></label>
        <label>Mobile number<input name="phone" maxLength={40} defaultValue={String(userEditor.phone ?? "")}/></label>
        <label>Role<select name="role" defaultValue={String(userEditor.role ?? "staff")}><option value="staff">Staff</option><option value="manager">Manager</option><option value="admin">Admin</option></select></label>
        {Boolean(userEditor.id) && <label>Status<select name="active" defaultValue={userEditor.active ? "true" : "false"}><option value="true">Active</option><option value="false">Inactive</option></select></label>}
        <label>{userEditor.id ? "New password (optional)" : "Temporary password"}<input name="password" type="password" minLength={12} maxLength={72} required={!userEditor.id} autoComplete="new-password"/></label>
        <div className="modal-actions"><button type="button" onClick={() => setUserEditor(null)}>Cancel</button><button className="primary" disabled={busy}>Save User</button></div>
      </form></div>}

      {paymentTarget && <div className="overlay"><form className="modal contact-form" onSubmit={recordPayment}>
        <h2>Record invoice payment</h2><p>Outstanding: {formatRupees(Number(paymentTarget.balance_paise ?? 0))}</p>
        <label>Amount (₹)<input name="amount" type="number" min="0.01" max={(Number(paymentTarget.balance_paise ?? 0) / 100).toFixed(2)} step="0.01" required/></label>
        <label>Method<select name="paymentMethod"><option value="cash">Cash</option><option value="upi">UPI (manual)</option><option value="card">Card (manual)</option><option value="net-banking">Net banking</option><option value="other">Other</option></select></label>
        <label>Reference<input name="reference" maxLength={120}/></label>
        <div className="modal-actions"><button type="button" onClick={() => setPaymentTarget(null)}>Cancel</button><button className="primary" disabled={busy}>Save Payment</button></div>
      </form></div>}

      <InvoicePreview
        invoice={invoice}
        onClose={() => setInvoice(null)}
        onDownloadPdf={() => void downloadInvoicePdf().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not generate invoice PDF."))}
        onLaunchRazorpay={() => void launchRazorpay()}
        onRecordPayment={() => setPaymentTarget(invoice.invoice)}
        busy={busy}
        formatRupees={formatRupees}
      />
    </div>);
}
async function loadRazorpayScript() {
    if (window.Razorpay)
        return;
    await new Promise((resolve, reject) => {
        const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
        const script = existing ?? document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => window.Razorpay ? resolve() : reject(new Error("Razorpay Checkout did not initialize."));
        script.onerror = () => reject(new Error("Razorpay Checkout could not be loaded."));
        if (!existing)
            document.head.appendChild(script);
    });
}
