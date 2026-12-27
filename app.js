// BrightPath : logique de l'application. Pour ajouter des offres, modifie offers.js seulement.
(function () {
  "use strict";

  var PAGE = 15; // nombre d'offres affichées avant « Voir plus »
  var TYPES = [
    ["tous", "Tout"], ["bourse", "Bourses"], ["emploi", "Emplois"],
    ["stage", "Stages"], ["benevolat", "Bénévolat"], ["auto", "À vérifier"]
  ];
  var LABEL = { stage: "Stage", emploi: "Emploi", bourse: "Bourse", benevolat: "Bénévolat" };
  var state = { tab: "accueil", mode: "offres", type: "tous", q: "", onlyOpen: true, shown: PAGE, country: "" };
  var view = document.getElementById("view");
  var AUTO = []; // offres trouvées par le robot, à vérifier (new-offers.json)
  var COUNTRIES = ["Burundi", "Rwanda", "RD Congo", "Kenya", "Tanzanie", "Ouganda", "Nigeria", "Ghana",
    "Cameroun", "Sénégal", "Côte d'Ivoire", "Éthiopie", "Maroc", "France"];
  var INTERESTS = [["bourse", "Bourses"], ["emploi", "Emplois"], ["stage", "Stages"], ["benevolat", "Bénévolat"]];
  var SLIDES = [
    ["Bienvenue", "Trouve ta prochaine opportunité", "Stages, emplois, bourses et bénévolat, au Burundi et dans le monde, réunis au même endroit."],
    ["Offres claires", "Un résumé en français et le lien officiel", "Chaque offre a sa date limite et le lien pour postuler. Méfie-toi de toute offre qui demande de l'argent pour candidater."],
    ["Besoin d'aide ?", "Un CV et une lettre qui font la différence", "Demande ton CV, ta lettre de motivation ou un coaching directement par e-mail."]
  ];
  var introStep = 0;
  // Adresse e-mail pour les demandes de services (peut aussi être mise dans CONFIG.email, dans offers.js)
  var CONTACT_EMAIL = "brightpartener@gmail.com";

  function slug(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  }
  OFFERS.forEach(function (o) { o.id = slug(o.title + " " + o.org); });

  /* ----- thème ----- */
  function currentTheme() {
    var t = null;
    try { t = localStorage.getItem("bp_theme"); } catch (e) {}
    return t === "light" ? "light" : "dark";
  }
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("bp_theme", t); } catch (e) {}
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "light" ? "#F1F1EE" : "#0F0F0F");
  }

  /* ----- profil (pays et centres d'intérêt) ----- */
  var profile = readProfile();
  function readProfile() {
    try {
      var p = JSON.parse(localStorage.getItem("bp_profile") || "{}");
      return { country: typeof p.country === "string" ? p.country : "", types: Array.isArray(p.types) ? p.types : [] };
    } catch (e) { return { country: "", types: [] }; }
  }
  function writeProfile() {
    try { localStorage.setItem("bp_profile", JSON.stringify(profile)); } catch (e) {}
  }
  // Offre réservée aux habitants d'un autre pays que celui du profil
  function restrictedElsewhere(o) {
    if (!profile.country || !/Réservé aux/.test(o.summary)) return false;
    return (o.place || "").indexOf(profile.country) < 0;
  }

  /* ----- favoris ----- */
  var favs = readFavs();
  function readFavs() {
    try { return JSON.parse(localStorage.getItem("bp_favs") || "[]"); } catch (e) { return []; }
  }
  function writeFavs() {
    try { localStorage.setItem("bp_favs", JSON.stringify(favs)); } catch (e) {}
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ----- dates ----- */
  function daysLeft(o) {
    if (!o.deadline) return null;
    var p = o.deadline.split("-");
    var end = new Date(+p[0], +p[1] - 1, +p[2]);
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((end - today) / 86400000);
  }
  function fmtDate(iso) {
    var m = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
    var p = iso.split("-");
    return parseInt(p[2], 10) + " " + m[parseInt(p[1], 10) - 1] + " " + p[0];
  }
  function isOpen(o) { var d = daysLeft(o); return d === null || d >= 0; }

  function badge(o) {
    var d = daysLeft(o);
    if (d === null) return '<span class="pill">Ouvert en continu</span>';
    if (d < 0) return '<span class="pill off">Expirée</span>';
    if (d === 0) return '<span class="pill late">Dernier jour</span>';
    if (d <= 7) return '<span class="pill late">' + d + (d > 1 ? " jours restants" : " jour restant") + "</span>";
    return '<span class="pill">Avant le ' + fmtDate(o.deadline) + "</span>";
  }

  function shareUrl(o) {
    var t = "BrightPath : " + o.title + " (" + o.org + ")" +
      (o.deadline ? " - avant le " + fmtDate(o.deadline) : "") + "\n" + o.link;
    return "https://wa.me/?text=" + encodeURIComponent(t);
  }

  function card(o) {
    var on = favs.indexOf(o.id) > -1;
    return '<article class="card' + (isOpen(o) ? "" : " expired") + '">' +
      '<div class="meta"><span class="type">' + esc(LABEL[o.type] || o.type) + "</span>" + badge(o) +
      (restrictedElsewhere(o) ? '<span class="pill warn">Peut-être non éligible</span>' : "") + "</div>" +
      "<h2>" + esc(o.title) + "</h2>" +
      '<p class="org">' + esc(o.org) + " · " + esc(o.place) + "</p>" +
      '<p class="sum">' + esc(o.summary) + "</p>" +
      '<p class="src">Source : ' + esc(o.source) + " · vérifié le " + esc(CONFIG.verifiedOn) +
      ". Confirme les critères sur le site officiel avant de postuler.</p>" +
      '<div class="actions">' +
      '<a class="btn main" href="' + esc(o.link) + '" target="_blank" rel="noopener">Postuler</a>' +
      '<button class="btn icon fav' + (on ? " on" : "") + '" data-fav="' + esc(o.id) + '" aria-pressed="' + on + '" aria-label="Favori">' + (on ? "★" : "☆") + "</button>" +
      '<a class="btn icon" href="' + shareUrl(o) + '" target="_blank" rel="noopener" aria-label="Partager sur WhatsApp">↗</a>' +
      "</div></article>";
  }

  /* ----- tri et filtres ----- */
  // 0 = à montrer d'abord ; plus le nombre est grand, plus l'offre passe après
  function rank(o) {
    var r = 0;
    if (restrictedElsewhere(o)) r += 2;
    if (profile.types.length && profile.types.indexOf(o.type) < 0) r += 1;
    return r;
  }
  function sorted(list) {
    return list.slice().sort(function (a, b) {
      var oa = isOpen(a), ob = isOpen(b);
      if (oa !== ob) return oa ? -1 : 1;
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      var da = daysLeft(a), db = daysLeft(b);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    });
  }
  function matches(o, withType) {
    if (withType && state.type !== "tous" && o.type !== state.type) return false;
    if (state.onlyOpen && !isOpen(o)) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return (o.title + " " + o.org + " " + o.place + " " + o.summary).toLowerCase().indexOf(q) > -1;
  }
  function autoMatches(o) {
    if (state.country && (o.country || "") !== state.country) return false;
    var q = state.q.trim().toLowerCase();
    return !q || (o.title + " " + (o.org || "") + " " + (o.country || "")).toLowerCase().indexOf(q) > -1;
  }
  function autoCard(o) {
    var label = LABEL[o.type] || "Opportunité";
    var dl = o.deadline ? badge(o) : "";
    var who = o.org ? esc(o.org) + " · " : "";
    var where = o.country ? esc(o.country) : "Pays à vérifier";
    return '<article class="card">' +
      '<div class="meta"><span class="type">' + esc(label) + '</span><span class="pill late">Non vérifié</span>' + dl + "</div>" +
      "<h2>" + esc(o.title) + "</h2>" +
      '<p class="org">' + who + where + "</p>" +
      '<p class="sum">Annonce publiée le ' + esc(fmtDate(o.published)) + ". Trouvée automatiquement : lis la page pour la date limite, les conditions et les pays admis.</p>" +
      '<p class="src">Source : ' + esc(o.source || "") + "</p>" +
      '<div class="actions"><a class="btn main" href="' + esc(o.link) + '" target="_blank" rel="noopener">Voir l\'annonce</a></div></article>';
  }
  function loadAuto() {
    if (!window.fetch) return;
    fetch("new-offers.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !Array.isArray(d.items)) return;
        var known = OFFERS.map(function (o) { return o.link; });
        var HOSTS = ["www.burundijobs.bi", "www.opportunitiesforafricans.com", "www.cameroondesks.com", "remotive.com", "www.arbeitnow.com", "jobicy.com"];
        AUTO = d.items.filter(function (i) {
          if (!i || !i.title || !i.published || !i.link) return false;
          var host = "";
          try { host = new URL(i.link).hostname; } catch (e) { return false; }
          if (i.link.indexOf("https://") !== 0 || HOSTS.indexOf(host) < 0) return false;
          if (known.indexOf(i.link) > -1) return false;
          return !i.deadline || isOpen(i);
        });
        if (state.tab === "offres") renderOffers();
      })
      .catch(function () {});
  }
  function countOf(type) {
    if (type === "auto") return AUTO.filter(autoMatches).length;
    return OFFERS.filter(function (o) {
      return (type === "tous" || o.type === type) && matches(o, false);
    }).length;
  }

  /* ----- écrans ----- */
  /* ----- écran d'accueil ----- */
  var FOLLOWED = ["Nations Unies", "UNICEF", "PNUD", "PAM", "OMS", "OIT", "FAO", "UNESCO", "Banque mondiale",
    "Union africaine", "Erasmus Mundus", "Fulbright", "Gates Cambridge", "Oxford"];
  function renderHome() {
    var open = OFFERS.filter(isOpen);
    function n(t) { return open.filter(function (o) { return o.type === t; }).length; }
    var sv = state.mode === "services";
    var hero = '<section class="hero home">' +
      '<div class="seg" role="group" aria-label="Je veux">' +
      '<button class="' + (sv ? "" : "on") + '" data-mode="offres">Offres</button>' +
      '<button class="' + (sv ? "on" : "") + '" data-mode="services">Services</button></div>' +
      (sv
        ? "<h2>Candidate avec un dossier <em>solide</em></h2><p>CV, lettre de motivation et coaching, écrits pour l'offre que tu vises.</p>"
        : "<h2>Trouve ta prochaine <em>opportunité</em></h2><p>Bourses, stages, emplois et bénévolat vérifiés, avec le lien officiel pour postuler.</p>") +
      '<button class="cta" data-tab="' + (sv ? "services" : "offres") + '">' +
      (sv ? "Voir les services" : "Voir les " + open.length + " offres") + ' <span aria-hidden="true">→</span></button></section>';
    var follow = '<p class="field-label">Nous suivons les offres de</p><div class="srcs">' +
      FOLLOWED.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>";
    function tile(label, count, type) {
      return '<button class="stat" data-go="' + type + '"><b>' + count + "</b><small>" + label + "</small></button>";
    }
    var stats = '<h3 class="sec">Aujourd\'hui sur BrightPath</h3><div class="stats">' +
      tile("Bourses", n("bourse"), "bourse") + tile("Stages", n("stage"), "stage") +
      tile("Emplois", n("emploi"), "emploi") + tile("Bénévolat", n("benevolat"), "benevolat") + "</div>";
    var soon = open.filter(function (o) { var d = daysLeft(o); return d !== null && d <= 30; })
      .sort(function (a, b) { return daysLeft(a) - daysLeft(b); }).slice(0, 3);
    var soonHtml = soon.length
      ? '<h3 class="sec">À saisir bientôt</h3><div class="list">' + soon.map(function (o) {
        return '<button class="soon" data-q="' + esc(o.title) + '"><span class="meta"><span class="type">' +
          esc(LABEL[o.type] || o.type) + "</span>" + badge(o) + "</span><b>" + esc(o.title) + "</b><small>" +
          esc(o.org) + "</small></button>";
      }).join("") + "</div>" : "";
    var help = '<article class="card help"><h2>Besoin d\'un CV ou d\'une lettre ?</h2>' +
      '<p class="sum">Un dossier écrit pour l\'offre que tu vises, avec un retour personnel. Paiement par Lumicash ou Ecocash au Burundi.</p>' +
      '<div class="actions"><button class="btn main" data-tab="services">Voir les services</button></div></article>';
    view.innerHTML = hero + follow + stats + soonHtml + help +
      '<p class="note">Méfie-toi de toute offre qui demande de l\'argent pour candidater. Confirme toujours les critères sur le site officiel.</p>';
  }

  function renderOffers() {
    var chips = TYPES.filter(function (t) { return t[0] !== "auto" || AUTO.length > 0; }).map(function (t) {
      return '<button class="chip' + (state.type === t[0] ? " on" : "") + '" data-type="' + t[0] + '">' +
        t[1] + "<small>" + countOf(t[0]) + "</small></button>";
    }).join("");
    var nOpen = OFFERS.filter(isOpen).length;
    var hello = '<div class="dash"><h2>Tableau de bord</h2><p>' + nOpen + " offre" + (nOpen > 1 ? "s" : "") +
      " ouverte" + (nOpen > 1 ? "s" : "") + " aujourd'hui" + (profile.country ? " · " + esc(profile.country) : "") + "</p></div>";
    view.innerHTML = hello +
      '<input id="q" class="search" type="search" placeholder="Chercher : ONU, master, France..." value="' + esc(state.q) + '" aria-label="Chercher une offre">' +
      '<div class="chips">' + chips + "</div>" +
      '<div class="row"><span id="count"></span>' +
      '<label class="switch"><input id="open" type="checkbox"' + (state.onlyOpen ? " checked" : "") + "> Seulement les ouvertes</label></div>" +
      '<div id="results"></div>';
    renderResults();
  }

  function renderResults() {
    if (state.type === "auto") {
      var al = AUTO.filter(autoMatches);
      var countries = [];
      AUTO.forEach(function (o) { if (o.country && countries.indexOf(o.country) < 0) countries.push(o.country); });
      countries.sort();
      var sel = '<select id="country" class="search" aria-label="Pays">' +
        '<option value="">Tous les pays</option>' +
        countries.map(function (c) { return '<option value="' + esc(c) + '"' + (state.country === c ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>";
      document.getElementById("count").textContent = al.length + " annonce" + (al.length > 1 ? "s" : "") + " à vérifier";
      document.getElementById("results").innerHTML = al.length
        ? sel + '<p class="note">Ces annonces sont trouvées par un robot. Je ne les ai pas vérifiées : lis la page avant de postuler.</p><div class="list">' + al.slice(0, state.shown).map(autoCard).join("") + "</div>" +
          (al.length > state.shown ? '<button class="btn more" data-more="1">Voir plus (' + (al.length - state.shown) + " autres)</button>" : "")
        : sel + '<p class="empty">Aucune annonce à vérifier pour le moment.</p>';
      return;
    }
    var list = sorted(OFFERS.filter(function (o) { return matches(o, true); }));
    var shown = list.slice(0, state.shown);
    document.getElementById("count").textContent = list.length + " offre" + (list.length > 1 ? "s" : "");
    var html = list.length
      ? '<div class="list">' + shown.map(card).join("") + "</div>"
      : '<p class="empty">Aucune offre ne correspond. Essaie un autre mot ou un autre type.</p>';
    if (list.length > shown.length) {
      html += '<button class="btn more" data-more="1">Voir plus (' + (list.length - shown.length) + " autres)</button>";
    }
    document.getElementById("results").innerHTML = html;
  }

  function renderFavs() {
    var list = sorted(OFFERS.filter(function (o) { return favs.indexOf(o.id) > -1; }));
    view.innerHTML = list.length
      ? '<div class="list">' + list.map(card).join("") + "</div>"
      : '<p class="empty">Pas encore de favori.<br>Touche ☆ sur une offre pour la garder ici.</p>';
  }

  function renderServices() {
    var wa = CONFIG.whatsapp;
    var mail = (typeof CONFIG.email === "string" && CONFIG.email) ? CONFIG.email : CONTACT_EMAIL;
    function ask(txt, title) {
      var out = "";
      if (wa) {
        out += '<a class="btn main" href="https://wa.me/' + esc(wa) + "?text=" + encodeURIComponent(txt) + '" target="_blank" rel="noopener">Demander sur WhatsApp</a>';
      }
      if (mail) {
        var body = txt + "\n\nMon nom :\nL'offre visée (lien) :\nMon pays :\n\nMerci.";
        out += '<a class="btn' + (wa ? "" : " main") + '" href="mailto:' + esc(mail) + "?subject=" +
          encodeURIComponent("BrightPath : " + title) + "&body=" + encodeURIComponent(body) + '">Demander par e-mail</a>';
      }
      return out || '<a class="btn main" aria-disabled="true">Bientôt disponible</a>';
    }
    // Prix : [en francs burundais, en dollars]
    var isBI = profile.country === "Burundi";
    var noCountry = !profile.country;
    function price(fbu, usd) {
      if (isBI) return fbu;
      if (noCountry) return usd + " (Burundi : " + fbu + ")";
      return usd;
    }
    var items = [
      ["CV", "Un CV clair, adapté à l'offre visée, en français ou en anglais.", "Bonjour, je voudrais un CV.", price("5 000 FBu", "8 $")],
      ["Lettre de motivation", "Une lettre personnalisée pour un stage, un emploi ou une bourse.", "Bonjour, je voudrais une lettre de motivation.", price("3 000 FBu", "5 $")],
      ["Pack CV + lettre", "Le CV et la lettre de motivation ensemble, au meilleur prix.", "Bonjour, je voudrais le pack CV + lettre de motivation.", price("7 000 FBu", "11 $")],
      ["Coaching candidature", "Un retour écrit sur ta candidature et des conseils pour préparer l'entretien ou le dossier de bourse, par e-mail.", "Bonjour, je voudrais un coaching pour ma candidature.", price("10 000 FBu", "15 $")]
    ];
    var pay = isBI ? "Paiement par Lumicash ou Ecocash."
      : (noCountry ? "Paiement par Lumicash ou Ecocash au Burundi, par virement bancaire ailleurs."
        : "Paiement par virement bancaire.");
    view.innerHTML =
      '<h3 class="sec">Services pour candidater</h3>' +
      '<div class="list">' + items.map(function (s) {
        return '<article class="card"><h2>' + s[0] + '</h2><p class="sum">' + s[1] + '</p>' +
          '<p class="org"><b>Prix : ' + s[3] + '</b></p>' +
          '<div class="actions">' + ask(s[2] + " (prix : " + s[3] + ")", s[0]) + "</div></article>";
      }).join("") + "</div>" +
      '<p class="note">' + pay + ' Tu paies avant la réception du document final. Écris-nous : nous te répondons avec les détails. Rien n\'est à payer pour postuler aux offres.</p>' +
      '<p class="note">Les prix s\'adaptent à ton pays : change-le dans Réglages, Mon profil.</p>';
  }

  function renderSettings() {
    var t = currentTheme();
    function opt(v, icon, name, desc) {
      return '<label class="opt' + (t === v ? " on" : "") + '">' +
        '<span class="swatch ' + v + '">' + icon + "</span>" +
        '<span style="flex:1"><b>' + name + "</b><small>" + desc + "</small></span>" +
        '<input type="radio" name="theme" value="' + v + '"' + (t === v ? " checked" : "") + "></label>";
    }
    var countryOpts = '<option value="">Autre pays / je ne précise pas</option>' + COUNTRIES.map(function (c) {
      return '<option value="' + esc(c) + '"' + (profile.country === c ? " selected" : "") + ">" + esc(c) + "</option>";
    }).join("");
    view.innerHTML =
      '<h3 class="sec">Application</h3>' +
      (isStandalone()
        ? '<p class="note">✓ BrightPath est installée sur ce téléphone.</p>'
        : '<button class="btn main" data-inst="go" style="width:100%">Installer l\'application</button>' +
          '<p class="note">Si rien ne s\'ouvre, touche le menu ⋮ de Chrome, puis « Installer l\'application ».</p>') +
      '<h3 class="sec">Mon profil</h3>' +
      '<select id="pcountry" class="search" aria-label="Mon pays">' + countryOpts + "</select>" +
      '<p class="field-label">Ce qui m\'intéresse</p>' + interestChips() +
      '<p class="note">Nous mettons en premier ce qui te correspond. Rien n\'est envoyé : ton profil reste sur ce téléphone.</p>' +
      '<button class="btn more" data-act="replay">Revoir la présentation</button>' +
      '<h3 class="sec">Apparence</h3><div class="opts">' +
      opt("dark", "☾", "Mode sombre", "Fond noir, repose les yeux le soir.") +
      opt("light", "☀", "Mode éclairage", "Fond clair, pratique en plein jour.") +
      '</div><p class="note">Ton choix est gardé sur ce téléphone.</p>';
  }

  /* ----- présentation (première ouverture) ----- */
  function interestChips() {
    return '<div class="chips wrap">' + INTERESTS.map(function (t) {
      var on = profile.types.indexOf(t[0]) > -1;
      return '<button class="chip' + (on ? " on" : "") + '" data-int="' + t[0] + '" aria-pressed="' + on + '">' + t[1] + "</button>";
    }).join("") + "</div>";
  }
  function renderIntro() {
    var el = document.getElementById("intro");
    var n = SLIDES.length;
    var top = '<div class="intro-top"><button class="link" data-act="skip">Passer</button></div>';
    if (introStep < n) {
      var s = SLIDES[introStep];
      var dots = SLIDES.map(function (x, i) { return '<span class="dot' + (i === introStep ? " on" : "") + '"></span>'; }).join("");
      el.innerHTML = top +
        '<div class="intro-mid"><img class="intro-logo" src="wolf.svg" alt="" width="96" height="96">' +
        '<p class="kicker">' + s[0] + "</p><h2>" + s[1] + '</h2><p class="lead">' + s[2] + "</p></div>" +
        '<div class="intro-bot"><div class="dots">' + dots + '</div><div class="actions">' +
        (introStep > 0 ? '<button class="btn" data-act="prev">Retour</button>' : "") +
        '<button class="btn main" data-act="next">' + (introStep === n - 1 ? "Continuer" : "Suivant") + "</button></div></div>";
    } else {
      var opts = '<option value="">Autre pays / je ne précise pas</option>' + COUNTRIES.map(function (c) {
        return '<option value="' + esc(c) + '"' + (profile.country === c ? " selected" : "") + ">" + esc(c) + "</option>";
      }).join("");
      el.innerHTML = top +
        '<div class="intro-mid"><p class="kicker">Ton profil</p><h2>Dis-nous ce que tu cherches</h2>' +
        '<p class="lead">Nous mettons en premier ce qui te correspond. Tu pourras changer ça dans Réglages.</p>' +
        '<p class="field-label">Ton pays</p><select id="pcountry" class="search" aria-label="Ton pays">' + opts + "</select>" +
        '<p class="field-label">Ce qui t\'intéresse (plusieurs choix possibles)</p>' + interestChips() + "</div>" +
        '<div class="intro-bot"><div class="actions"><button class="btn" data-act="prev">Retour</button>' +
        '<button class="btn main" data-act="finish">Commencer</button></div></div>';
    }
    window.scrollTo(0, 0);
  }
  function finishIntro() {
    try { localStorage.setItem("bp_done", "1"); } catch (e) {}
    document.documentElement.classList.remove("intro");
    state.tab = "accueil"; state.shown = PAGE;
    render();
    window.scrollTo(0, 0);
  }
  function introAct(a) {
    if (a === "next") { introStep++; renderIntro(); }
    else if (a === "prev") { if (introStep > 0) introStep--; renderIntro(); }
    else if (a === "skip" || a === "finish") finishIntro();
    else if (a === "replay") { introStep = 0; document.documentElement.classList.add("intro"); renderIntro(); }
  }

  function render() {
    if (state.tab === "accueil") renderHome();
    else if (state.tab === "offres") renderOffers();
    else if (state.tab === "favoris") renderFavs();
    else if (state.tab === "reglages") renderSettings();
    else renderServices();
    var fc = document.getElementById("favCount");
    fc.textContent = favs.length;
    fc.hidden = favs.length === 0;
    document.querySelectorAll(".tabs button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.tab === state.tab);
    });
  }

  /* ----- événements ----- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-inst],[data-act],[data-int],[data-mode],[data-go],[data-q],[data-tab],[data-type],[data-fav],[data-more]");
    if (!t) return;
    if (t.dataset.inst) { installAct(t.dataset.inst); return; }
    if (t.dataset.act) { introAct(t.dataset.act); return; }
    if (t.dataset.int) {
      var k = profile.types.indexOf(t.dataset.int);
      if (k > -1) profile.types.splice(k, 1); else profile.types.push(t.dataset.int);
      writeProfile();
      t.classList.toggle("on");
      t.setAttribute("aria-pressed", String(k === -1));
      return;
    }
    if (t.dataset.mode) { state.mode = t.dataset.mode; renderHome(); return; }
    if (t.dataset.go) { state.tab = "offres"; state.type = t.dataset.go; state.q = ""; state.shown = PAGE; window.scrollTo(0, 0); }
    if (t.dataset.q) { state.tab = "offres"; state.type = "tous"; state.q = t.dataset.q; state.shown = PAGE; window.scrollTo(0, 0); }
    if (t.dataset.more) { state.shown += PAGE; renderResults(); return; }
    if (t.dataset.tab) { if (t.dataset.tab === "offres" && state.tab !== "offres") state.q = ""; state.tab = t.dataset.tab; window.scrollTo(0, 0); }
    if (t.dataset.type) { state.type = t.dataset.type; state.shown = PAGE; }
    if (t.dataset.fav) {
      var i = favs.indexOf(t.dataset.fav);
      if (i > -1) favs.splice(i, 1); else favs.push(t.dataset.fav);
      writeFavs();
      if (state.tab === "offres") {
        t.classList.toggle("on");
        t.textContent = i > -1 ? "☆" : "★";
        t.setAttribute("aria-pressed", String(i === -1));
        var fc = document.getElementById("favCount");
        fc.textContent = favs.length; fc.hidden = favs.length === 0;
        return;
      }
    }
    render();
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "q") { state.q = e.target.value; state.shown = PAGE; renderResults(); }
  });
  document.addEventListener("change", function (e) {
    if (e.target.name === "theme") { applyTheme(e.target.value); renderSettings(); return; }
    if (e.target.id === "pcountry") { profile.country = e.target.value; writeProfile(); return; }
    if (e.target.id === "country") { state.country = e.target.value; state.shown = PAGE; renderResults(); return; }
    if (e.target.id === "open") { state.onlyOpen = e.target.checked; state.shown = PAGE; renderOffers(); }
  });

  /* ----- bannière « Installer l'application » (rapide, dès l'ouverture) ----- */
  var installEvt = null;
  var MOBILE = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  var IOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function installSnoozed() {
    try { return Date.now() - (+localStorage.getItem("bp_inst") || 0) < 3 * 86400000; } catch (e) { return false; }
  }
  function hideInstall() {
    var b = document.getElementById("install");
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }
  function showInstall(mode) {
    if (isStandalone() || installSnoozed()) return;
    var old = document.getElementById("install");
    if (old) { if (mode !== "native") return; hideInstall(); }
    var msg = mode === "native" ? "Accès rapide, comme une vraie application."
      : mode === "ios" ? "Touche Partager, puis « Sur l'écran d'accueil »."
      : "Touche le menu ⋮ du navigateur, puis « Installer l'application ».";
    var b = document.createElement("div");
    b.id = "install";
    b.innerHTML = '<img src="wolf.svg" alt="" width="36" height="36"><span><b>Installe BrightPath</b><small>' + msg + "</small></span>" +
      (mode === "native" ? '<button class="btn main" data-inst="go">Installer</button>' : "") +
      '<button class="btn icon" data-inst="no" aria-label="Fermer">✕</button>';
    document.body.appendChild(b);
  }
  function installAct(a) {
    if (a === "no") {
      try { localStorage.setItem("bp_inst", String(Date.now())); } catch (e) {}
      hideInstall();
    } else if (a === "go" && installEvt) {
      var ev = installEvt; installEvt = null;
      hideInstall();
      ev.prompt();
      if (ev.userChoice) ev.userChoice.then(function () {}, function () {});
    } else if (a === "go") {
      // Chrome ne propose pas l'installation automatique : on montre comment faire dans le menu
      try { localStorage.removeItem("bp_inst"); } catch (e) {}
      hideInstall();
      showInstall(IOS ? "ios" : "manual");
    }
  }
  (function () {
    var st = document.createElement("style");
    st.textContent = "#install{position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:6;" +
      "display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--card);border:1px solid var(--line);" +
      "border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.4);max-width:576px;margin:0 auto}" +
      "#install span{flex:1;min-width:0}#install b{display:block;font-size:.92rem}" +
      "#install small{display:block;color:var(--muted);font-size:.78rem;line-height:1.3}" +
      "#install .btn{flex:none;padding:10px 14px}#install .btn.icon{width:40px;padding:10px 0}" +
      "html.intro #install{display:none}" +
      ".top{position:relative}#instBtn{position:absolute;top:calc(12px + env(safe-area-inset-top,0px));right:0;padding:8px 14px;font-size:.85rem;min-height:0}" +
      "html.intro #instBtn{display:none}" +
      ".hero{position:relative;overflow:hidden;margin-top:10px;padding:28px 20px 22px;border:1px solid var(--line);border-radius:22px;" +
      "background:radial-gradient(120% 90% at 100% 105%,rgba(255,255,255,.13),transparent 62%),radial-gradient(70% 60% at 0% 0%,rgba(255,107,61,.10),transparent 70%),var(--card)}" +
      ".hero:after{content:'';position:absolute;right:-70px;bottom:-110px;width:260px;height:260px;border-radius:50%;" +
      "border:1px solid rgba(255,255,255,.10);box-shadow:0 0 0 26px rgba(255,255,255,.03),0 0 0 54px rgba(255,255,255,.02);pointer-events:none}" +
      ":root[data-theme=light] .hero:after{border-color:rgba(0,0,0,.08);box-shadow:0 0 0 26px rgba(0,0,0,.03),0 0 0 54px rgba(0,0,0,.02)}" +
      ".hero>*{position:relative;z-index:1}" +
      ".hero-pill{display:inline-block;padding:5px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card2);color:var(--muted);font-size:.78rem}" +
      ".hero h2{margin:16px 0 10px;font-size:clamp(1.9rem,8.5vw,2.6rem);line-height:1.08;font-weight:700;letter-spacing:-.02em}" +
      ".hero h2 em{font-family:Georgia,'Times New Roman',serif;font-style:italic;font-weight:400;letter-spacing:0}" +
      ".hero p{margin:0 0 20px;color:var(--muted);font-size:.95rem;max-width:30em}" +
      ".hero-actions{display:flex;gap:10px;flex-wrap:wrap}.hero-actions .btn{flex:none;padding:12px 20px;text-decoration:none}" +
      ".tabs button{font-size:.78rem}" +
      ".seg{display:inline-flex;padding:4px;border:1px solid var(--line);border-radius:999px;background:var(--card2)}" +
      ".seg button{border:0;background:none;color:var(--muted);font:inherit;font-weight:700;font-size:.85rem;padding:8px 20px;border-radius:999px;cursor:pointer}" +
      ".seg button.on{background:var(--btn);color:var(--btn-fg)}" +
      ".hero.home{padding:22px 18px 20px}.hero.home h2{margin-top:26px;font-size:clamp(2rem,9.5vw,2.8rem)}" +
      ".cta{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:16px;border:0;border-radius:999px;" +
      "background:var(--btn);color:var(--btn-fg);font:inherit;font-weight:800;font-size:1.02rem;cursor:pointer;box-shadow:0 8px 28px rgba(255,255,255,.14)}" +
      ":root[data-theme=light] .cta{box-shadow:0 8px 24px rgba(0,0,0,.18)}" +
      ".srcs{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}.srcs::-webkit-scrollbar{display:none}" +
      ".srcs span{flex:none;padding:7px 13px;border:1px solid var(--line);border-radius:999px;color:var(--muted);font-size:.82rem;white-space:nowrap}" +
      ".stats{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
      ".stat{text-align:left;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--fg);font:inherit;cursor:pointer}" +
      ".stat b{display:block;font-size:1.9rem;line-height:1.1;letter-spacing:-.02em}.stat small{color:var(--muted);font-size:.85rem}" +
      ".soon{display:block;width:100%;text-align:left;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--fg);font:inherit;cursor:pointer}" +
      ".soon .meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}.soon b{display:block;font-size:1rem;line-height:1.3}" +
      ".soon small{display:block;margin-top:4px;color:var(--muted);font-size:.85rem}" +
      ".help{margin-top:18px}.dash h2{margin:12px 0 2px;font-size:1.45rem}.dash p{margin:0 0 12px;color:var(--muted)}" +
      ".card{border-radius:26px;padding:22px 20px;gap:12px}" +
      ".card h2{font-size:1.55rem;line-height:1.15;font-weight:800;letter-spacing:-.02em}" +
      ".card .org{font-size:1rem}" +
      ".card .meta .type{background:var(--ember);color:#fff;padding:6px 13px;border-radius:999px;font-size:.78rem;letter-spacing:.01em;text-transform:none;font-weight:700}" +
      ".card .pill{border-radius:999px;padding:6px 13px;font-size:.8rem;letter-spacing:0;text-transform:none}" +
      ".card .actions{margin-top:8px;align-items:center}" +
      ".card .actions .btn.main{background:var(--btn);color:var(--btn-fg);border-color:var(--btn);border-radius:999px;padding:17px 12px;font-size:1.02rem;font-weight:800}" +
      ".card .actions .btn.icon{border-radius:999px;width:56px;height:56px;padding:0;display:flex;align-items:center;justify-content:center;font-size:1.2rem}";
    document.head.appendChild(st);
    var nav = document.querySelector(".tabs");
    if (nav && !nav.querySelector('[data-tab="accueil"]')) {
      var ab = document.createElement("button");
      ab.setAttribute("data-tab", "accueil"); ab.textContent = "Accueil";
      nav.insertBefore(ab, nav.firstChild);
    }
    if (!isStandalone()) {
      var hb = document.createElement("button");
      hb.id = "instBtn"; hb.className = "btn";
      hb.setAttribute("data-inst", "go"); hb.textContent = "Installer";
      var top = document.querySelector(".top");
      if (top) top.appendChild(hb);
    }
  })();
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installEvt = e;
    showInstall("native");
  });
  window.addEventListener("appinstalled", function () { installEvt = null; hideInstall(); });
  // Si le navigateur ne propose rien tout seul : on montre quand même comment faire (téléphones seulement)
  setTimeout(function () {
    if (!installEvt && MOBILE) showInstall(IOS ? "ios" : "manual");
  }, 2500);

  renderIntro();
  render();
  loadAuto();

  // Balayer l'écran de présentation vers la gauche ou la droite
  var touchX = null;
  document.getElementById("intro").addEventListener("touchstart", function (e) { touchX = e.touches[0].clientX; }, { passive: true });
  document.getElementById("intro").addEventListener("touchend", function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) < 60 || introStep >= SLIDES.length) return;
    if (dx < 0) introAct("next"); else if (introStep > 0) introAct("prev");
  }, { passive: true });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
