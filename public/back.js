// Le bouton Retour (celui du téléphone, du navigateur, ou le geste) referme ce qui est ouvert, du plus récent au plus ancien,
// au lieu de quitter Harfang. Pour cela, l'historique du navigateur a autant d'étapes que la page a de choses ouvertes : on
// en ajoute quand on ouvre, on recule quand on referme autrement.
import { closeMenu } from './ui.js';

let layers = () => [];
let have = 0;      // étapes ajoutées
let moving = false; // un recul demandé par la page, pas par la personne
let closing = 0;   // ce que Retour est en train de fermer : cela peut prendre un moment (un brouillon à enregistrer)
let leaving = 0;   // la page s'en va (rechargement) : reculer l'en empêcherait
let timer = 0, wired = false;

// À appeler quand quelque chose s'ouvre ou se ferme.
export function backCheck(ms = 80) { clearTimeout(timer); timer = setTimeout(align, ms); }
function align() {
  if (moving || closing || Date.now() < leaving) return;
  const want = layers().length;
  while (have < want) history.pushState({ harfang: ++have }, '');
  if (have <= want) return;
  moving = true;
  history.go(want - have);
  setTimeout(() => { if (moving) { moving = false; have = Number(history.state?.harfang) || 0; } }, 1500); // le navigateur n'a pas reculé
}
// « open » rend ce qui est ouvert, du dessous vers le dessus : de quoi fermer chaque chose.
export function followBack(open) {
  layers = open;
  if (wired) return backCheck();
  wired = true;
  have = Number(history.state?.harfang) || 0; // page rechargée : elle repart de rien, l'historique non
  addEventListener('popstate', (e) => {
    const to = Number(e.state?.harfang) || 0, n = have - to;
    have = to;
    if (moving) { moving = false; return backCheck(); }
    if (n > 0) {
      const over = [...document.querySelectorAll('dialog[open]')].pop();
      // Une fenêtre peut vouloir demander avant de se fermer, ou revenir d'abord en arrière en elle-même (voir dialog()).
      if (closeMenu()) { /* ce qui est par-dessus d'abord */ } else if (over) (over.tryClose ? over.tryClose() : over.close());
      else for (const close of layers().slice(-n).reverse()) { closing++; Promise.resolve(close()).catch(() => {}).finally(() => { closing--; backCheck(); }); }
    }
    return backCheck();
  });
  addEventListener('beforeunload', () => { leaving = Date.now() + 4000; });
  new MutationObserver(() => backCheck()).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });
  backCheck();
}
