const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'db.json');

const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
});
const upload = multer({ storage });

function readDB() { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
function writeDB(db) { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8'); }
function currentUser(req) { return req.session.user || null; }
function requireLogin(req, res, next) { if (!req.session.user) return res.redirect('/library-login'); next(); }
function requireSuper(req, res, next) { if (!req.session.user || req.session.user.role !== 'SUPER_ADMIN') return res.redirect('/admin-login'); next(); }
function findLibrary(db, slug) { return db.libraries.find(l => l.slug === slug && l.approved); }
function libData(db, lib) {
  return {
    lib,
    announcements: db.announcements.filter(a => a.global || a.libraryId === lib.id),
    events: db.events.filter(e => e.libraryId === lib.id && !e.archive),
    archive: db.events.filter(e => e.libraryId === lib.id && e.archive),
    games: db.games.filter(g => g.libraryId === lib.id)
  };
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(session({ secret: 'kutuphane-demo-secret', resave: false, saveUninitialized: false }));
app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res, next) => { res.locals.user = currentUser(req); next(); });

app.get('/', (req, res) => {
  const db = readDB();
  res.render('home', { libraries: db.libraries.filter(l => l.approved), announcements: db.announcements, title: 'Dijital Kütüphane' });
});

app.get('/library-login', (req, res) => res.render('login', { type: 'library', error: null, title: 'Kütüphane Girişi' }));
app.post('/library-login', (req, res) => {
  const db = readDB(); const { email, password } = req.body;
  const user = db.users.find(u => u.email === email && u.password === password && u.role === 'LIBRARY_ADMIN');
  if (!user) return res.render('login', { type: 'library', error: 'E-posta veya şifre hatalı.', title: 'Kütüphane Girişi' });
  const lib = db.libraries.find(l => l.id === user.libraryId);
  if (!lib || !lib.approved) return res.render('login', { type: 'library', error: 'Kütüphane henüz onaylanmamış.', title: 'Kütüphane Girişi' });
  req.session.user = { id: user.id, email: user.email, role: user.role, libraryId: user.libraryId };
  res.redirect('/library-panel');
});

app.get('/admin-login', (req, res) => res.render('login', { type: 'admin', error: null, title: 'Admin Girişi' }));
app.post('/admin-login', (req, res) => {
  const db = readDB(); const { email, password } = req.body;
  const user = db.users.find(u => u.email === email && u.password === password && u.role === 'SUPER_ADMIN');
  if (!user) return res.render('login', { type: 'admin', error: 'Admin bilgileri hatalı.', title: 'Admin Girişi' });
  req.session.user = { id: user.id, email: user.email, role: user.role };
  res.redirect('/admin-panel');
});

app.get('/library-register', (req, res) => res.render('register', { error: null, ok: null, title: 'Kütüphane Başvurusu' }));
app.post('/library-register', (req, res) => {
  const db = readDB(); const { name, email, city, district } = req.body;
  if (!email.endsWith('@ktb.gov.tr')) return res.render('register', { error: 'Sadece @ktb.gov.tr e-posta kabul edilir.', ok: null, title: 'Kütüphane Başvurusu' });
  const id = 'lib' + Date.now();
  db.libraries.push({ id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, city, district, approved: false, email, phone: '', address: '', short: '', about: '', hours: '', score: 0, rank: 'Başlangıç', logo: '/img/default-logo.svg', banner: '/img/banner-library.svg', logoPosX: 50, logoPosY: 50, logoZoom: 1.15, bannerPosX: 50, bannerPosY: 50, members:0, visitors:0, eventsCount:0, archiveCount:0, gamesCount:0, social:{} });
  db.users.push({ id: 'u' + Date.now(), email, password: '123456', role: 'LIBRARY_ADMIN', libraryId: id });
  writeDB(db); res.render('register', { error: null, ok: 'Başvuru alındı. Süper admin onayı bekliyor.', title: 'Kütüphane Başvurusu' });
});

app.get('/logout', (req, res) => { req.session.destroy(() => res.redirect('/')); });

app.get('/library-panel', requireLogin, (req, res) => {
  const db = readDB(); const lib = db.libraries.find(l => l.id === req.session.user.libraryId);
  res.render('library-panel', { ...libData(db, lib), title: 'Kütüphane Paneli' });
});

app.post('/library-panel/settings', requireLogin, upload.fields([{ name:'logo' }, { name:'banner' }]), (req, res) => {
  const db = readDB(); const lib = db.libraries.find(l => l.id === req.session.user.libraryId);
  Object.assign(lib, {
    name: req.body.name || lib.name, short: req.body.short || '', about: req.body.about || '', hours: req.body.hours || '',
    phone: req.body.phone || '', address: req.body.address || '',
    logoPosX: Number(req.body.logoPosX || 50), logoPosY: Number(req.body.logoPosY || 50), logoZoom: Number(req.body.logoZoom || 1.15),
    bannerPosX: Number(req.body.bannerPosX || 50), bannerPosY: Number(req.body.bannerPosY || 50)
  });
  if (req.files.logo) lib.logo = '/uploads/' + req.files.logo[0].filename;
  if (req.files.banner) lib.banner = '/uploads/' + req.files.banner[0].filename;
  writeDB(db); res.redirect('/library-panel');
});

app.post('/library-panel/events', requireLogin, (req, res) => {
  const db = readDB();
  db.events.push({ id:'e'+Date.now(), libraryId:req.session.user.libraryId, title:req.body.title, category:req.body.category, date:req.body.date, time:req.body.time, place:req.body.place, minAge:Number(req.body.minAge), maxAge:Number(req.body.maxAge), capacity:Number(req.body.capacity), poster:req.body.poster || '📚', description:req.body.description, archive:false, applications:[] });
  writeDB(db); res.redirect('/library-panel');
});

app.get('/admin-panel', requireSuper, (req, res) => {
  const db = readDB(); res.render('admin-panel', { db, title: 'Süper Admin Paneli' });
});
app.post('/admin-panel/approve/:id', requireSuper, (req, res) => { const db = readDB(); const lib = db.libraries.find(l => l.id === req.params.id); if (lib) lib.approved = true; writeDB(db); res.redirect('/admin-panel'); });
app.post('/admin-panel/global-announcement', requireSuper, (req, res) => { const db = readDB(); db.announcements.unshift({ id:'a'+Date.now(), libraryId:null, title:req.body.title, date:new Date().toISOString().slice(0,10), global:true }); writeDB(db); res.redirect('/admin-panel'); });

app.get('/:slug', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('library-public', { ...libData(db, lib), title: lib.name }); });
app.get('/:slug/events', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('events', { ...libData(db, lib), title: 'Etkinlikler' }); });
app.post('/:slug/events/:id/apply', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); const ev = db.events.find(e => e.id === req.params.id && e.libraryId === lib.id); if (ev) ev.applications.push(req.body); writeDB(db); res.redirect(`/${lib.slug}/events`); });
app.get('/:slug/archive', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('archive', { ...libData(db, lib), title: 'Arşiv' }); });
app.get('/:slug/games', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('games', { ...libData(db, lib), title: 'Zeka Oyunları' }); });
app.get('/:slug/about', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('about', { ...libData(db, lib), title: 'Hakkımızda' }); });
app.get('/:slug/contact', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('contact', { ...libData(db, lib), title: 'İletişim' }); });
app.get('/:slug/survey', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); res.render('survey', { ...libData(db, lib), title: 'Anket', ok:null }); });
app.post('/:slug/survey', (req, res, next) => { const db = readDB(); const lib = findLibrary(db, req.params.slug); if (!lib) return next(); db.surveys.push({ id:'s'+Date.now(), libraryId:lib.id, ...req.body }); writeDB(db); res.render('survey', { ...libData(db, lib), title: 'Anket', ok:'Anketiniz kaydedildi. Teşekkür ederiz.' }); });

app.use((req, res) => res.status(404).render('404', { title: 'Sayfa Bulunamadı' }));
app.listen(PORT, () => console.log(`Dijital Kütüphane Platformu çalışıyor: http://localhost:${PORT}`));
