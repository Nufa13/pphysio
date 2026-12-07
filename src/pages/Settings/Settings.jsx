import React, { useEffect, useState } from 'react';
import PageWrapper from '../../components/UI/PageWrapper';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import StaffManagement from '../../components/Staff/StaffManagement';
import { THERAPISTS } from '../../utils/data';
import { Save, Building, User, Percent, Download, Smartphone, Monitor, CheckCircle2 } from 'lucide-react';

const HospitalPaymentSettings = () => {
  const { hospitals, getSettingsForHospital, savePaymentSettings } = useApp();
  const { isAdmin } = useAuth();

  const [drafts, setDrafts] = useState({});

  useEffect(() => {
    const next = {};
    (hospitals || []).forEach((h) => {
      const settings = getSettingsForHospital(h.id);
      next[h.id] = {
        hospital: settings.hospitalPercentage,
        personal: settings.personalPercentage,
      };
    });
    setDrafts(next);
  }, [hospitals, getSettingsForHospital]);

  if (!isAdmin) {
    return (
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ color: 'var(--teal)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Percent size={16} /> Hospital Payment Settings
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Only an Administrator can change the hospital / personal payment percentages.
        </p>
      </div>
    );
  }

  const updateDraft = (hospitalId, key, value) => {
    const numeric = Math.max(0, Math.min(100, Number(value) || 0));
    setDrafts((prev) => {
      const current = prev[hospitalId] || { hospital: 30, personal: 70 };
      if (key === 'hospital') {
        return {
          ...prev,
          [hospitalId]: {
            hospital: numeric,
            personal: Math.round((100 - numeric) * 100) / 100,
          },
        };
      }
      return {
        ...prev,
        [hospitalId]: {
          hospital: Math.round((100 - numeric) * 100) / 100,
          personal: numeric,
        },
      };
    });
  };

  const save = async (hospitalId) => {
    const draft = drafts[hospitalId];
    if (!draft) return;
    await savePaymentSettings(hospitalId, draft.hospital, draft.personal);
  };

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3 style={{ color: 'var(--teal)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Percent size={16} /> Hospital Payment Settings
      </h3>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
        Configure how each session amount is split between the hospital charge and Nihara's
        personal payment. Percentages must total 100%. New sessions use these settings.
      </p>

      {(hospitals || []).length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--orange)' }}>
          No hospitals loaded. Run the hospitals/payments migration SQL first.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {hospitals.map((h) => {
            const draft = drafts[h.id] || { hospital: 30, personal: 70 };
            return (
              <div
                key={h.id}
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: 10,
                  padding: 12,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 10 }}>{h.name}</div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Hospital %</label>
                    <input
                      className="form-control"
                      type="number"
                      min={0}
                      max={100}
                      value={draft.hospital}
                      onChange={(e) => updateDraft(h.id, 'hospital', e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label>My Payment %</label>
                    <input
                      className="form-control"
                      type="number"
                      min={0}
                      max={100}
                      value={draft.personal}
                      onChange={(e) => updateDraft(h.id, 'personal', e.target.value)}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <small style={{ color: 'var(--text-muted)' }}>
                    Split: {draft.hospital}% hospital / {draft.personal}% personal
                  </small>
                  <button className="btn btn-primary btn-sm" onClick={() => save(h.id)}>
                    <Save size={13} /> Save
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const InstallAppCard = () => {
  const [promptEvent, setPromptEvent] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
      setStandalone(isStandalone);
    };

    checkStandalone();
    setPromptEvent(window.__ppInstallPrompt || null);

    const syncPrompt = () => setPromptEvent(window.__ppInstallPrompt || null);
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener('pp-install-available', syncPrompt);
    window.addEventListener('pp-install-done', onInstalled);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('pp-install-available', syncPrompt);
      window.removeEventListener('pp-install-done', onInstalled);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    const event = promptEvent || window.__ppInstallPrompt;
    if (!event) return;

    event.prompt();
    try {
      const choice = await event.userChoice;
      if (choice?.outcome === 'accepted') setInstalled(true);
    } catch {
      // The browser may already have consumed the prompt.
    }
    window.__ppInstallPrompt = null;
    setPromptEvent(null);
  };

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3 style={{ color: 'var(--teal)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Download size={16} /> Install as an App
      </h3>

      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.6 }}>
        Install this web app on <strong>Android</strong> or <strong>Windows</strong> from Chrome.
        It then opens in its own window with an app icon — no browser address bar. This installs
        a PWA; to publish a real APK/AAB for the Play Store, package the live URL with
        PWABuilder or Capacitor.
      </p>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {standalone ? (
          <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={13} /> Already installed on this device
          </span>
        ) : installed ? (
          <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={13} /> Installed — open it from your app list
          </span>
        ) : promptEvent ? (
          <button type="button" className="btn btn-primary" onClick={handleInstall}>
            <Download size={14} /> Install App
          </button>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            If the button is not shown, use the browser menu to install the app.
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 14 }}>
        <div style={{ padding: 12, border: '1px solid var(--border-color)', borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <Smartphone size={15} /> Android (Chrome)
          </strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Open the site → tap the ⋮ menu → <em>Add to Home screen</em> or <em>Install app</em>.
          </span>
        </div>

        <div style={{ padding: 12, border: '1px solid var(--border-color)', borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <Monitor size={15} /> Windows (Chrome / Edge)
          </strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Open the site → click the install icon in the address bar, or ⋮ → <em>Install People's Physio</em>.
          </span>
        </div>
      </div>
    </div>
  );
};

const Settings = () => {
  const { showToast } = useApp();
  const [clinic, setClinic] = useState({
    name: "People's Physio",
    tagline: 'Your Health, Our Priority',
    phone: '+94 77 123 4567',
    email: 'info@peoplesphysio.lk',
    address: 'No. 25, Galle Road, Colombo 06, Sri Lanka',
    regNo: 'PHY/SL/2020/001',
    openTime: '08:00',
    closeTime: '18:00',
    currency: 'LKR',
    dateFormat: 'DD/MM/YYYY',
  });

  const save = () => showToast('Settings saved successfully!');

  return (
    <PageWrapper>
    <div>
      <div className="page-header">
        <div><h1>Settings</h1><p>Manage clinic and system settings</p></div>
        <button className="btn btn-primary" onClick={save}><Save size={15} /> Save Changes</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Clinic Info */}
        <div className="card">
          <h3 style={{ color: 'var(--teal)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Building size={16} /> Clinic Information
          </h3>
          <div className="form-group"><label>Clinic Name</label>
            <input className="form-control" value={clinic.name} onChange={e => setClinic(c => ({...c, name: e.target.value}))} /></div>
          <div className="form-group"><label>Tagline</label>
            <input className="form-control" value={clinic.tagline} onChange={e => setClinic(c => ({...c, tagline: e.target.value}))} /></div>
          <div className="form-group"><label>Registration No.</label>
            <input className="form-control" value={clinic.regNo} onChange={e => setClinic(c => ({...c, regNo: e.target.value}))} /></div>
          <div className="form-group"><label>Phone</label>
            <input className="form-control" value={clinic.phone} onChange={e => setClinic(c => ({...c, phone: e.target.value}))} /></div>
          <div className="form-group"><label>Email</label>
            <input className="form-control" type="email" value={clinic.email} onChange={e => setClinic(c => ({...c, email: e.target.value}))} /></div>
          <div className="form-group"><label>Address</label>
            <textarea className="form-control" rows={2} value={clinic.address} onChange={e => setClinic(c => ({...c, address: e.target.value}))} /></div>
        </div>

        {/* System Settings */}
        <div className="card">
          <h3 style={{ color: 'var(--teal)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            <User size={16} /> System Settings
          </h3>
          <div className="form-row">
            <div className="form-group"><label>Opening Time</label>
              <input className="form-control" type="time" value={clinic.openTime} onChange={e => setClinic(c => ({...c, openTime: e.target.value}))} /></div>
            <div className="form-group"><label>Closing Time</label>
              <input className="form-control" type="time" value={clinic.closeTime} onChange={e => setClinic(c => ({...c, closeTime: e.target.value}))} /></div>
          </div>
          <div className="form-group"><label>Currency</label>
            <select className="form-control" value={clinic.currency} onChange={e => setClinic(c => ({...c, currency: e.target.value}))}>
              <option value="LKR">LKR — Sri Lankan Rupee</option>
              <option value="USD">USD — US Dollar</option>
            </select>
          </div>
          <div className="form-group"><label>Date Format</label>
            <select className="form-control" value={clinic.dateFormat} onChange={e => setClinic(c => ({...c, dateFormat: e.target.value}))}>
              <option value="DD/MM/YYYY">DD/MM/YYYY (Sri Lankan)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>

          <div style={{ padding: '14px', background: 'var(--teal-light)', borderRadius: 8, marginTop: 12, border: '1px solid var(--border-color)' }}>
            <div style={{ fontWeight: 700, color: 'var(--teal)', marginBottom: 6 }}>Registered Therapists</div>
            {THERAPISTS.map(t => (
              <div key={t} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-color)', fontSize: 13, color: 'var(--text-main)' }}>
                {t}
              </div>
            ))}
          </div>
        </div>
      </div>

      <InstallAppCard />

      <HospitalPaymentSettings />

      <StaffManagement />
    </div>
    </PageWrapper>
  );
};

export default Settings;
