/* Texte de démonstration intégré à l'application */
(function (root) {
  'use strict';
  var DEMO = {
    titre: 'Discours de démonstration',
    categorie: 'Démonstration',
    contenu: [
      'Bonjour à toutes et à tous, et merci d\'être venus si nombreux ce soir.',
      '',
      'Je voudrais commencer par une petite confidence. Pendant des années, j\'ai eu peur de parler en public. Mes mains tremblaient, ma voix se perdait, et j\'avais toujours l\'impression d\'oublier l\'essentiel au moment précis où il fallait le dire.',
      '',
      'Alors j\'ai appris une chose simple : un bon discours n\'est pas un texte récité par cœur. C\'est une conversation. On regarde les gens, on respire, on prend le temps de laisser les idées arriver jusqu\'à eux.',
      '',
      'Ce prompteur a été pensé exactement pour cela. Il écoute votre voix et fait avancer le texte au rythme de votre lecture. Si vous vous arrêtez pour respirer, il vous attend. Si vous hésitez, il patiente. Et si vous sautez une phrase, il retrouve tout seul le bon passage.',
      '',
      'Essayez maintenant : faites une pause de quelques secondes, puis reprenez votre lecture. Vous verrez que le texte s\'arrête, puis repart avec vous, sans à-coups.',
      '',
      'Vous pouvez aussi sauter directement au paragraphe suivant. Le logiciel doit le reconnaître après quelques mots seulement.',
      '',
      'Parlons maintenant de notre projet. Depuis trois ans, notre équipe travaille chaque jour pour rendre la culture accessible à tous. Nous avons organisé des ateliers dans les écoles, des rencontres dans les bibliothèques et des spectacles dans les villages les plus isolés.',
      '',
      'Rien de tout cela n\'aurait été possible sans vous. Sans les bénévoles qui installent les chaises à sept heures du matin. Sans les partenaires qui nous font confiance. Sans le public, enfin, qui revient à chaque rendez-vous avec la même curiosité.',
      '',
      'L\'année prochaine, nous voulons aller plus loin. Nous ouvrirons deux nouveaux lieux de rencontre, nous lancerons un festival au printemps, et nous inviterons les jeunes de la région à prendre la parole à leur tour.',
      '',
      'Car c\'est bien de cela qu\'il s\'agit : donner à chacun l\'envie et les moyens de s\'exprimer. Prendre la parole, ce n\'est pas réservé à quelques-uns. C\'est un droit, et c\'est aussi un plaisir.',
      '',
      'Je terminerai par une phrase qu\'un ami m\'a dite un jour, juste avant que je monte sur scène : ne cherche pas à être parfait, cherche à être sincère.',
      '',
      'Merci à toutes et à tous, et belle soirée.'
    ].join('\n')
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = DEMO;
  else root.CTPDemo = DEMO;
})(this);
