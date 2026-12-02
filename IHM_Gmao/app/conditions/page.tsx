import type { Metadata } from "next";
import { LegalPage } from "@/components/Legal";

export const metadata: Metadata = { title: "Conditions d'utilisation – AMDEC" };

export default function Page() {
  return (
    <LegalPage title="Conditions d'utilisation" updated="[à compléter]">
      <p className="rounded-md border border-danger/40 bg-white p-3 text-sm">
        MODÈLE À COMPLÉTER ET À FAIRE RELIRE avant la mise en service publique. Les conditions commerciales (tarifs,
        facturation, résiliation) seront ajoutées avec la mise en place des abonnements.
      </p>
      <h2>Objet</h2>
      <p>
        AMDEC est un service en ligne de gestion de maintenance édité par [nom ou raison sociale]. En créant un espace ou un
        compte, vous acceptez ces conditions.
      </p>
      <h2>Compte et responsabilités</h2>
      <ul>
        <li>Vous fournissez des informations exactes et gardez votre mot de passe confidentiel.</li>
        <li>L'administrateur de l'espace gère les comptes et les droits de ses utilisateurs.</li>
        <li>Vous restez responsable des données que vous saisissez et de leur licéité.</li>
      </ul>
      <h2>Usage acceptable</h2>
      <p>
        Il est interdit de perturber le service, d'accéder aux données d'autres entreprises, d'envoyer des contenus illicites
        ou d'utiliser l'assistant IA pour des usages étrangers à la maintenance.
      </p>
      <h2>Assistant IA</h2>
      <p>
        L'assistant fournit des informations à titre indicatif et peut se tromper. Les décisions de maintenance et de sécurité
        des personnes restent de la responsabilité de l'utilisateur, qui doit vérifier les informations importantes.
      </p>
      <h2>Disponibilité et données</h2>
      <p>
        Nous mettons tout en œuvre pour assurer la disponibilité du service, sans garantie d'absence d'interruption. Les
        données peuvent être supprimées par l'utilisateur ou l'entreprise à tout moment (voir la politique de confidentialité).
      </p>
      <h2>Responsabilité</h2>
      <p>[Clause de limitation de responsabilité à faire rédiger par un juriste.]</p>
      <h2>Droit applicable</h2>
      <p>Droit français. [Tribunal compétent à préciser.]</p>
      <h2>Contact</h2>
      <p>[adresse e-mail de contact]</p>
    </LegalPage>
  );
}
