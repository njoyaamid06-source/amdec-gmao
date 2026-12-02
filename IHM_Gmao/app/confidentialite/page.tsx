import type { Metadata } from "next";
import { LegalPage } from "@/components/Legal";

export const metadata: Metadata = { title: "Politique de confidentialité – AMDEC" };

export default function Page() {
  return (
    <LegalPage title="Politique de confidentialité" updated="[à compléter]">
      <p className="rounded-md border border-danger/40 bg-white p-3 text-sm">
        MODÈLE À COMPLÉTER ET À FAIRE RELIRE avant la mise en service publique : remplacez chaque mention entre crochets
        et vérifiez le texte avec un juriste ou la CNIL.
      </p>
      <h2>Qui sommes-nous ?</h2>
      <p>
        AMDEC est un logiciel de gestion de maintenance (GMAO) édité par [nom ou raison sociale, adresse, SIRET].
        Contact : [adresse e-mail de contact]. Responsable de la protection des données : [nom ou « l'éditeur »].
      </p>
      <h2>Rôles</h2>
      <p>
        Pour les données de votre entreprise (équipements, ordres de travail, personnel), votre entreprise est responsable du
        traitement et AMDEC agit comme sous-traitant. Pour les données de gestion de votre compte et la sécurité du service,
        AMDEC est responsable du traitement.
      </p>
      <h2>Données traitées</h2>
      <ul>
        <li>Compte : nom, adresse e-mail, rôle, mot de passe (stocké chiffré, jamais en clair).</li>
        <li>Activité : équipements, ordres de travail, temps passés, pièces, demandes d'intervention, habilitations.</li>
        <li>Signalements par QR code : nom et moyen de contact saisis par la personne qui signale.</li>
        <li>Données techniques : adresse IP et journaux de sécurité (limitation des tentatives, détection d'abus).</li>
        <li>Assistant IA : les questions posées et les données de maintenance nécessaires pour y répondre.</li>
      </ul>
      <h2>Finalités et bases légales</h2>
      <ul>
        <li>Fournir le service demandé (exécution du contrat).</li>
        <li>Sécuriser le service et prévenir les abus (intérêt légitime).</li>
        <li>Respecter nos obligations légales.</li>
      </ul>
      <h2>Assistant IA et sous-traitants</h2>
      <p>
        L'assistant IA transmet à un fournisseur de modèles d'IA ([nom du fournisseur, pays d'hébergement]) uniquement les
        informations nécessaires pour répondre à la question posée. L'assistant ne modifie aucune donnée sans validation de
        l'utilisateur. Hébergement : [hébergeur, pays]. Paiement (si applicable) : [prestataire].
      </p>
      <h2>Durée de conservation</h2>
      <p>
        Les données sont conservées tant que l'espace de l'entreprise est actif. À la suppression de l'espace, elles sont
        effacées ; les sauvegardes sont purgées sous [14 jours]. Lorsqu'un utilisateur supprime son compte, son identité est
        retirée et l'historique de l'entreprise est conservé sans l'identifier.
      </p>
      <h2>Vos droits</h2>
      <p>
        Vous pouvez demander l'accès, la rectification, l'effacement, la limitation, l'opposition et la portabilité de vos
        données en écrivant à [adresse e-mail]. Vous pouvez supprimer votre compte vous-même depuis « Mon compte ». Vous
        pouvez aussi saisir la CNIL (cnil.fr).
      </p>
      <h2>Sécurité</h2>
      <p>
        Connexions chiffrées (HTTPS), mots de passe chiffrés, isolation stricte des données entre entreprises, sauvegardes
        régulières, limitation des tentatives de connexion.
      </p>
    </LegalPage>
  );
}
