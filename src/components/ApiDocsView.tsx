import { Code, FileJson, Lock, Users, FileText, Activity, ShoppingCart, Smartphone, Image, File, Settings, CreditCard, Package, Wrench, Gamepad2, Rocket, UploadCloud, Database, AlertTriangle, ExternalLink, Server, Monitor, BookOpen, Usb, ClipboardCheck } from 'lucide-react';
import { useState } from 'react';

interface Endpoint {
  method: string;
  path: string;
  description: string;
  auth?: boolean;
  creator?: boolean;
  playground?: boolean;
  params?: { name: string; type: string; description: string }[];
  body?: { name: string; type: string; description: string }[];
  response?: string;
}

interface ApiSection {
  title: string;
  icon: React.ReactNode;
  color: string;
  endpoints: Endpoint[];
}

interface ApiDocsViewProps {
  onNavigate?: (tab: string) => void;
}

type GuideKey = 'deployment' | 'go-deployment' | 'android-reader';

export default function ApiDocsView({ onNavigate }: ApiDocsViewProps) {
  const [docTab, setDocTab] = useState<'guides' | 'reference'>('guides');
  const [guideKey, setGuideKey] = useState<GuideKey>('deployment');
  const [expandedEndpoint, setExpandedEndpoint] = useState<string | null>(null);

  const scrollToPlayground = () => {
    const el = document.getElementById('section-taghunter-playground-api');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const apiSections: ApiSection[] = [
    {
      title: 'Authentification administrateur',
      icon: <Lock className="w-5 h-5" />,
      color: 'bg-blue-500',
      endpoints: [
        {
          method: 'POST',
          path: '/backend/api/auth.php?action=login',
          description: 'Authentifier un administrateur et créer une session',
          auth: false,
          body: [
            { name: 'email', type: 'string', description: "Adresse e-mail de l'administrateur" },
            { name: 'password', type: 'string', description: "Mot de passe de l'administrateur" },
          ],
          response: '{ "user": { "id": 1, "email": "admin@example.com", "name": "Admin" }, "message": "Login successful" }',
        },
        {
          method: 'POST',
          path: '/backend/api/auth.php?action=logout',
          description: 'Terminer la session en cours',
          auth: true,
          response: '{ "message": "Logout successful" }',
        },
        {
          method: 'GET',
          path: '/backend/api/auth.php?action=check',
          description: "Vérifier le statut d'authentification actuel",
          auth: false,
          response: '{ "user": { "id": 1, "email": "admin@example.com", "name": "Admin" } }',
        },
      ],
    },
    {
      title: 'Administrateurs',
      icon: <Users className="w-5 h-5" />,
      color: 'bg-slate-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/admin_users.php?action=list',
          description: 'Récupérer tous les administrateurs',
          auth: true,
          response: '{ "admins": [{ "id": 1, "email": "admin@example.com", "name": "Admin Name", "created_at": "2024-01-15T10:30:00", "updated_at": "2024-01-15T10:30:00" }] }',
        },
        {
          method: 'POST',
          path: '/backend/api/admin_users.php?action=create',
          description: 'Créer un administrateur',
          auth: true,
          body: [
            { name: 'email', type: 'string', description: "E-mail de l'administrateur (obligatoire, e-mail valide)" },
            { name: 'password', type: 'string', description: "Mot de passe de l'administrateur (obligatoire, 8 caractères minimum)" },
            { name: 'name', type: 'string', description: "Nom de l'administrateur (facultatif)" },
          ],
          response: '{ "admin": { "id": 1, "email": "admin@example.com", "name": "Admin Name", "created_at": "2024-01-15T10:30:00", "updated_at": "2024-01-15T10:30:00" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/admin_users.php?action=update',
          description: 'Mettre à jour un administrateur existant',
          auth: true,
          body: [
            { name: 'id', type: 'integer', description: "ID de l'administrateur (obligatoire)" },
            { name: 'email', type: 'string', description: "E-mail de l'administrateur (facultatif, e-mail valide)" },
            { name: 'password', type: 'string', description: "Mot de passe de l'administrateur (facultatif, 8 caractères minimum)" },
            { name: 'name', type: 'string', description: "Nom de l'administrateur (facultatif)" },
          ],
          response: '{ "admin": { "id": 1, "email": "updated@example.com", "name": "Updated Name", "created_at": "2024-01-15T10:30:00", "updated_at": "2024-01-15T11:00:00" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/admin_users.php?action=delete',
          description: 'Supprimer un administrateur (impossible de supprimer son propre compte)',
          auth: true,
          body: [
            { name: 'id', type: 'integer', description: "ID de l'administrateur (obligatoire)" },
          ],
          response: '{ "success": true }',
        },
      ],
    },
    {
      title: 'Authentification licencié (sécurisée)',
      icon: <Lock className="w-5 h-5" />,
      color: 'bg-indigo-500',
      endpoints: [
        {
          method: 'POST',
          path: '/backend/api/secure_auth.php?action=request-code',
          description: 'Demander un code OTP ou un lien magique pour une authentification sans mot de passe',
          auth: false,
          body: [
            { name: 'email', type: 'string', description: "Adresse e-mail du licencié ou de l'administrateur" },
            { name: 'type', type: 'string', description: '"otp" ou "magic_link" (par défaut : otp)' },
          ],
          response: '{ "success": true, "message": "Code sent to your email", "expires_in": 900 }',
        },
        {
          method: 'POST',
          path: '/backend/api/secure_auth.php?action=verify-code',
          description: "Vérifier le code OTP et recevoir un jeton d'authentification",
          auth: false,
          body: [
            { name: 'email', type: 'string', description: "Adresse e-mail du licencié ou de l'administrateur" },
            { name: 'code', type: 'string', description: 'Code OTP à 6 chiffres' },
          ],
          response: '{ "success": true, "data": { "token": "auth_token_here", "expires_at": "2024-01-15T10:30:00Z", "user_id": "uuid-here", "user_type": "client", "email": "client@example.com", "name": "Client Name" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/secure_auth.php?action=validate',
          description: "Valider le jeton d'authentification",
          auth: false,
          body: [
            { name: 'token', type: 'string', description: "Jeton d'authentification (ou à envoyer dans l'en-tête X-Auth-Token)" },
          ],
          response: '{ "valid": true, "user_id": "uuid-here", "user_type": "client", "email": "client@example.com", "name": "Client Name", "expires_at": "2024-01-15T10:30:00Z" }',
        },
        {
          method: 'POST',
          path: '/backend/api/secure_auth.php?action=refresh',
          description: "Renouveler le jeton d'authentification avant son expiration",
          auth: false,
          body: [
            { name: 'token', type: 'string', description: "Jeton d'authentification actuel" },
          ],
          response: '{ "success": true, "data": { "token": "new_auth_token_here", "expires_at": "2024-01-15T12:30:00Z" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/secure_auth.php?action=logout',
          description: "Révoquer le jeton d'authentification",
          auth: false,
          body: [
            { name: 'token', type: 'string', description: "Jeton d'authentification à révoquer" },
          ],
          response: '{ "success": true, "message": "Logged out successfully" }',
        },
      ],
    },
    {
      title: 'Licenciés',
      icon: <Users className="w-5 h-5" />,
      color: 'bg-green-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/clients.php?action=list',
          description: 'Récupérer tous les licenciés',
          auth: true,
          response: '{ "data": [{ "id": 1, "email": "client@example.com", "name": "Client Name", "company": "Acme Corp", "phone": "+1234567890", "notes": "VIP client", "license_type": "premium", "billing_up_to_date": true, "created_at": "2024-01-15T10:30:00Z" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/clients.php?action=get&id={id}',
          description: 'Récupérer un licencié par son ID',
          auth: true,
          params: [{ name: 'id', type: 'integer', description: 'ID du licencié' }],
          response: '{ "data": { "id": 1, "email": "client@example.com", "name": "Client Name", "company": "Acme Corp", "phone": "+1234567890", "notes": "VIP client", "license_type": "premium", "billing_up_to_date": true, "created_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/clients.php?action=create',
          description: 'Créer un licencié',
          auth: true,
          body: [
            { name: 'email', type: 'string', description: 'E-mail du licencié (obligatoire)' },
            { name: 'name', type: 'string', description: 'Nom du licencié (obligatoire)' },
            { name: 'company', type: 'string', description: "Nom de l'entreprise (facultatif)" },
            { name: 'phone', type: 'string', description: 'Numéro de téléphone (facultatif)' },
            { name: 'notes', type: 'string', description: 'Notes (facultatif)' },
            { name: 'license_type', type: 'string', description: '"access" ou "premium" (facultatif)' },
            { name: 'billing_up_to_date', type: 'boolean', description: 'Statut de facturation (facultatif)' },
          ],
          response: '{ "data": { "id": 1, "email": "client@example.com", "name": "Client Name", "company": "Acme Corp", "phone": "+1234567890", "notes": "VIP client", "license_type": "premium", "billing_up_to_date": true, "created_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'PUT',
          path: '/backend/api/clients.php?action=update',
          description: 'Mettre à jour un licencié existant',
          auth: true,
          body: [
            { name: 'id', type: 'integer', description: 'ID du licencié (obligatoire)' },
            { name: 'email', type: 'string', description: 'E-mail du licencié (facultatif)' },
            { name: 'name', type: 'string', description: 'Nom du licencié (facultatif)' },
            { name: 'company', type: 'string', description: "Nom de l'entreprise (facultatif)" },
            { name: 'phone', type: 'string', description: 'Numéro de téléphone (facultatif)' },
            { name: 'notes', type: 'string', description: 'Notes (facultatif)' },
            { name: 'license_type', type: 'string', description: '"access" ou "premium" (facultatif)' },
            { name: 'billing_up_to_date', type: 'boolean', description: 'Statut de facturation (facultatif)' },
          ],
          response: '{ "data": { "id": 1, "email": "updated@example.com", "name": "Updated Name", "company": "Acme Corp", "phone": "+1234567890", "notes": "VIP client", "license_type": "premium", "billing_up_to_date": true, "created_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'GET',
          path: '/backend/api/clients.php?action=creator_list&email={email}',
          description: 'Récupérer tous les licenciés (API Creator - administrateurs uniquement)',
          auth: false,
          creator: true,
          params: [{ name: 'email', type: 'string', description: "E-mail de l'administrateur pour l'authentification" }],
          response: '{ "success": true, "data": [{ "id": 1, "email": "client@example.com", "name": "Client Name", "company": "Acme Corp", "phone": "+1234567890", "notes": "VIP client", "license_type": "premium", "billing_up_to_date": true, "playground_version": "1.0.0", "creator_version": "1.0.0", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" }], "message": "Clients retrieved successfully" }',
        },
        {
          method: 'DELETE',
          path: '/backend/api/clients.php?action=delete&id={id}',
          description: 'Supprimer un licencié',
          auth: true,
          params: [{ name: 'id', type: 'integer', description: 'ID du licencié' }],
          response: '{ "message": "Client deleted successfully" }',
        },
      ],
    },
    {
      title: 'Scénarios',
      icon: <FileText className="w-5 h-5" />,
      color: 'bg-purple-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/scenarios.php?action=list',
          description: "Récupérer tous les scénarios, ou ceux d'un licencié donné",
          auth: true,
          params: [
            { name: 'client_id', type: 'integer', description: 'Filtrer par ID de licencié (facultatif)' },
          ],
          response: '{ "scenarios": [{ "id": 1, "client_id": 1, "title": "Scenario Title", "description": "Scenario description", "game_data": "{\\"key\\":\\"value\\"}", "game_type": "puzzle", "uniqid": "scenario_674fb123a45e6", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/scenarios.php?action=get&id={id}',
          description: 'Récupérer un scénario par son ID',
          auth: true,
          params: [{ name: 'id', type: 'integer', description: 'ID du scénario' }],
          response: '{ "scenario": { "id": 1, "client_id": 1, "title": "Scenario Title", "description": "Scenario description", "game_data": "{\\"key\\":\\"value\\"}", "game_type": "puzzle", "uniqid": "scenario_674fb123a45e6", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/scenarios.php?action=create',
          description: 'Créer un scénario depuis Taghunter Creator (authentification par e-mail)',
          auth: false,
          creator: true,
          body: [
            { name: 'email', type: 'string', description: "E-mail de l'utilisateur (licencié ou administrateur) pour l'authentification (obligatoire)" },
            { name: 'scenarioData', type: 'JSON string', description: 'Objet de données du scénario contenant title, description, uniqid, game_type, scenario_type, data, media, scenario_layout (obligatoire)' },
          ],
          response: '{ "success": true, "data": { "id": 1, "title": "New Scenario", "description": "Description", "client_id": 1, "data": "{\\"key\\":\\"value\\"}", "medias": "{}", "game_type": "puzzle", "scenario_type": "multiplayer", "scenario_layout": "[]", "uniqid": "scenario_674fb123a45e6", "created_at": "2024-01-15T10:30:00Z" }, "message": "Scenario created successfully" }',
        },
        {
          method: 'POST',
          path: '/backend/api/scenarios.php?action=update',
          description: 'Mettre à jour un scénario existant',
          auth: true,
          body: [
            { name: 'id', type: 'integer', description: 'ID du scénario (obligatoire)' },
            { name: 'title', type: 'string', description: 'Titre du scénario (facultatif)' },
            { name: 'description', type: 'string', description: 'Description du scénario (facultatif)' },
            { name: 'zip_file', type: 'file', description: 'Fichier média à téléverser (facultatif)' },
          ],
          response: '{ "success": true, "scenario": { "id": 1, "title": "Updated Scenario", "description": "Updated description", "updated_at": "2024-01-15T11:00:00Z" }, "message": "Scenario updated successfully" }',
        },
        {
          method: 'POST/DELETE',
          path: '/backend/api/scenarios.php?action=delete',
          description: 'Supprimer un scénario',
          auth: true,
          body: [{ name: 'id', type: 'integer', description: 'ID du scénario' }],
          response: '{ "success": true, "message": "Scenario deleted successfully" }',
        },
        {
          method: 'POST',
          path: '/backend/api/scenarios.php?action=upload_media',
          description: "Téléverser un fichier média dans un scénario. Connexion obligatoire (X-Auth-Token) : un administrateur peut téléverser dans tout scénario, un licencié seulement dans les siens. Fichiers commençant par un point et extensions exécutables (.php, .phtml, .sh…) refusés.",
          auth: true,
          creator: true,
          body: [
            { name: 'email', type: 'string', description: "Ignoré pour l'authentification, conservé dans les journaux (facultatif)" },
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario (obligatoire)' },
            { name: 'file', type: 'file', description: 'Fichier média à téléverser (obligatoire)' },
          ],
          response: '{ "success": true, "data": { "name": "icon.png", "path": "/media/scenarios/scenario_674fb123a45e6/icon.png", "url": "https://studio.taghunter.fr/media/scenarios/scenario_674fb123a45e6/icon.png" }, "message": "File uploaded successfully" }',
        },
      ],
    },
    {
      title: 'Fichiers de scénario',
      icon: <File className="w-5 h-5" />,
      color: 'bg-rose-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/scenario_files.php?action=list&scenario_id={id}',
          description: 'Récupérer tous les fichiers associés à un scénario',
          auth: true,
          params: [{ name: 'scenario_id', type: 'integer', description: 'ID du scénario' }],
          response: '{ "files": [{ "id": 1, "scenario_id": 1, "name": "Document", "file_path": "scenario_674fb123a45e6/files/document_1234567890.pdf", "file_size": 524288, "mime_type": "application/pdf", "created_at": "2024-01-15T10:30:00" }] }',
        },
        {
          method: 'POST',
          path: '/backend/api/scenario_files.php?action=upload',
          description: 'Téléverser un fichier dans un scénario (depuis Creator - authentification par e-mail)',
          auth: false,
          creator: true,
          body: [
            { name: 'email', type: 'string', description: "E-mail de l'utilisateur (licencié ou administrateur) pour l'authentification (obligatoire)" },
            { name: 'scenario_id', type: 'integer', description: 'ID du scénario (obligatoire)' },
            { name: 'name', type: 'string', description: "Nom d'affichage du fichier (obligatoire)" },
            { name: 'file', type: 'file', description: 'Fichier à téléverser (obligatoire, 50 Mo max.)' },
          ],
          response: '{ "success": true, "data": { "id": 1, "scenario_id": 1, "name": "Document", "file_path": "scenario_674fb123a45e6/files/document_1234567890.pdf", "file_size": 524288, "mime_type": "application/pdf", "created_at": "2024-01-15T10:30:00" }, "message": "File uploaded successfully" }',
        },
        {
          method: 'POST',
          path: '/backend/api/scenario_files.php?action=delete',
          description: 'Supprimer un fichier de scénario (depuis Creator - authentification par e-mail)',
          auth: false,
          creator: true,
          body: [
            { name: 'email', type: 'string', description: "E-mail de l'utilisateur (licencié ou administrateur) pour l'authentification (obligatoire)" },
            { name: 'id', type: 'integer', description: 'ID du fichier (obligatoire)' }
          ],
          response: '{ "success": true, "message": "File deleted successfully" }',
        },
        {
          method: 'GET',
          path: '/backend/api/scenario_files.php?action=download_zip&uniqid={uniqid}&email={email}',
          description: 'Télécharger tous les fichiers du scénario en archive ZIP (pour Playground/le client)',
          auth: false,
          params: [
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario' },
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié (doit avoir accès au scénario)' },
          ],
          response: '(Binary zip file with all scenario files)',
        },
      ],
    },
    {
      title: 'Médias',
      icon: <Image className="w-5 h-5" />,
      color: 'bg-violet-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/media.php?action=list',
          description: 'Récupérer tous les fichiers médias de tous les scénarios',
          auth: true,
          response: '{ "media": [{ "id": "md5hash", "name": "video.mp4", "scenario_uniqid": "scenario_674fb123a45e6", "path": "/media/scenarios/scenario_674fb123a45e6/video.mp4", "url": "https://studio.taghunter.fr/media/scenarios/scenario_674fb123a45e6/video.mp4", "size": 1048576, "mime_type": "video/mp4", "created_at": "2024-01-15T10:30:00", "updated_at": "2024-01-15T10:30:00" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/media.php?action=get&uniqid={uniqid}&filename={filename}',
          description: 'Récupérer un fichier média par uniqid du scénario et nom de fichier',
          auth: true,
          params: [
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario' },
            { name: 'filename', type: 'string', description: 'Nom du fichier média' },
          ],
          response: '{ "media": { "id": "md5hash", "name": "video.mp4", "scenario_uniqid": "scenario_674fb123a45e6", "path": "/media/scenarios/scenario_674fb123a45e6/video.mp4", "url": "https://studio.taghunter.fr/media/scenarios/scenario_674fb123a45e6/video.mp4", "size": 1048576, "mime_type": "video/mp4", "created_at": "2024-01-15T10:30:00", "updated_at": "2024-01-15T10:30:00" } }',
        },
        {
          method: 'GET',
          path: '/backend/api/media.php?action=scenarios&uniqid={uniqid}',
          description: "Récupérer les scénarios qui utilisent les fichiers médias d'un uniqid de scénario donné",
          auth: true,
          params: [
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario' },
          ],
          response: '{ "scenarios": [{ "id": 1, "title": "Scenario Title", "description": "Description", "game_type": "puzzle", "uniqid": "scenario_674fb123a45e6", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" }] }',
        },
        {
          method: 'POST',
          path: '/backend/api/media.php?action=delete',
          description: 'Supprimer un fichier média (suppression en masse possible en appelant plusieurs fois)',
          auth: true,
          body: [
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario (obligatoire)' },
            { name: 'filename', type: 'string', description: 'Nom du fichier média (obligatoire)' },
          ],
          response: '{ "success": true, "message": "Media file deleted successfully" }',
        },
      ],
    },
    {
      title: 'Scénarios du licencié',
      icon: <ShoppingCart className="w-5 h-5" />,
      color: 'bg-amber-500',
      endpoints: [
        {
          method: 'POST',
          path: '/backend/api/client_scenarios.php?action=add',
          description: 'Ajouter un scénario produit à un licencié',
          auth: true,
          body: [
            { name: 'client_id', type: 'integer', description: 'ID du licencié (obligatoire)' },
            { name: 'scenario_id', type: 'integer', description: 'ID du scénario produit (obligatoire)' },
          ],
          response: '{ "success": true, "message": "Scenario added to client successfully" }',
        },
        {
          method: 'POST',
          path: '/backend/api/client_scenarios.php?action=remove',
          description: "Retirer un scénario produit d'un licencié",
          auth: true,
          body: [
            { name: 'client_id', type: 'integer', description: 'ID du licencié (obligatoire)' },
            { name: 'scenario_id', type: 'integer', description: 'ID du scénario produit (obligatoire)' },
          ],
          response: '{ "success": true, "message": "Scenario removed from client successfully" }',
        },
        {
          method: 'GET',
          path: '/backend/api/client_scenarios.php?action=list&client_id={id}',
          description: 'Récupérer tous les scénarios produits attribués à un licencié',
          auth: true,
          params: [{ name: 'client_id', type: 'integer', description: 'ID du licencié' }],
          response: '[{ "id": 1, "client_id": 1, "scenario_id": 5, "granted_at": "2024-01-15T10:30:00Z", "granted_by": 1, "granted_by_email": "admin@example.com", "title": "Product Scenario", "description": "...", "game_type": "puzzle", "uniqid": "scenario_674fb123a45e6" }]',
        },
      ],
    },
    {
      title: 'Puces du licencié',
      icon: <CreditCard className="w-5 h-5" />,
      color: 'bg-slate-600',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/cards.php?action=get_metadata',
          description: 'Récupérer les métadonnées du fichier de puces du licencié authentifié',
          auth: true,
          response: '{ "data": { "id": 1, "client_id": "uuid", "version": 1, "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z", "has_file": true } }',
        },
        {
          method: 'GET',
          path: '/backend/api/cards.php?action=get_data',
          description: 'Récupérer les données des puces lues depuis le fichier CSV (licencié uniquement). Le CSV doit avoir les en-têtes : key_name, color, key_number, id',
          auth: true,
          response: '{ "success": true, "data": [{ "key_name": "Key 1", "color": "red", "key_number": "001", "id": "uuid-here" }], "headers": ["key_name", "color", "key_number", "id"], "count": 1 }',
        },
        {
          method: 'POST',
          path: '/backend/api/cards.php?action=upload',
          description: 'Téléverser un fichier CSV de puces (licencié uniquement). Le fichier doit avoir les en-têtes : key_name, color, key_number, id',
          auth: true,
          body: [
            { name: 'file', type: 'file', description: 'Fichier CSV avec les en-têtes : key_name, color, key_number, id (obligatoire)' },
          ],
          response: '{ "success": true, "version": 2 }',
        },
        {
          method: 'GET',
          path: '/backend/api/cards.php?action=download',
          description: 'Télécharger le fichier CSV des puces (licencié uniquement)',
          auth: true,
          response: '(Binary CSV file with Content-Type: text/csv)',
        },
        {
          method: 'DELETE',
          path: '/backend/api/cards.php?action=delete',
          description: 'Supprimer le fichier de puces et ses métadonnées (licencié uniquement)',
          auth: true,
          response: '{ "success": true }',
        },
      ],
    },
    {
      title: 'Appareils du licencié',
      icon: <Smartphone className="w-5 h-5" />,
      color: 'bg-stone-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/devices.php?action=list',
          description: 'Récupérer tous les appareils du licencié authentifié',
          auth: true,
          response: '{ "devices": [{ "id": 1, "client_id": "uuid", "device_uniq": "device-123", "playground_version": "1.0.0", "cards_file_version": 1, "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" }] }',
        },
      ],
    },
    {
      title: 'TagHunter Playground API',
      icon: <Gamepad2 className="w-5 h-5" />,
      color: 'bg-cyan-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_user_scenarios&email={email}',
          description: 'Récupérer tous les scénarios accessibles à un utilisateur selon son type de licence',
          auth: false,
          playground: true,
          params: [{ name: 'email', type: 'string', description: 'Adresse e-mail du licencié' }],
          response: '{ "client": { "id": 1, "email": "client@example.com", "licence_type": "premium", "company_name": "Acme Corp" }, "scenarios": [{ "id": 1, "title": "Scenario Title", "description": "Description", "game_type": "puzzle", "uniqid": "scenario_674fb123a45e6" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_available_scenarios&email={email}',
          description: "Récupérer les scénarios produits que l'utilisateur n'a pas encore achetés (licence access uniquement)",
          auth: false,
          playground: true,
          params: [{ name: 'email', type: 'string', description: 'Adresse e-mail du licencié' }],
          response: '{ "scenarios": [{ "id": 5, "title": "Product Scenario", "description": "Available for purchase", "game_type": "puzzle", "scenario_type": "product", "uniqid": "scenario_674fb123a45e6" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_scenario_game_data&email={email}&uniqid={uniqid}',
          description: "Récupérer les données de jeu et les informations médias d'un scénario (le licencié doit y avoir accès)",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario' },
          ],
          response: '{ "scenario": { "id": 1, "name": "Scenario Title", "uniqid": "scenario_674fb123a45e6", "scenario_type": "custom" }, "game_data": { "game_meta": { "font": "Arial", "title": "Game Title", "levels": {} }, "translations": { "fr": {} } }, "medias": { "images": { "game_visual": "game_visual.png" }, "levels": {}, "sounds": {}, "videos": {}, "enigmas": [] } }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_available_scenario_data&email={email}&uniqid={uniqid}',
          description: "Récupérer les métadonnées et les informations médias d'un scénario sans les données de jeu complètes (version légère)",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario' },
          ],
          response: '{ "scenario": { "id": 1, "name": "Scenario Title", "uniqid": "scenario_674fb123a45e6", "scenario_type": "custom", "available_for_purchase": true }, "medias": { "images": { "game_visual": "game_visual.png" }, "levels": {}, "sounds": {}, "videos": {}, "enigmas": [] } }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_media&email={email}&uniqid={uniqid}&filename={filename}',
          description: "Récupérer un fichier média d'un scénario (le licencié doit y avoir accès). Les fichiers sont servis depuis media/scenarios/{uniqid}/{filename}.",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
            { name: 'uniqid', type: 'string', description: 'Identifiant unique du scénario - correspond au dossier media/scenarios/{uniqid}/' },
            { name: 'filename', type: 'string', description: 'Nom du fichier média dans le dossier du scénario' },
          ],
          response: '(Binary file content with appropriate Content-Type header - file served from media/scenarios/{uniqid}/{filename})',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_billing_status&email={email}',
          description: "Récupérer le statut de facturation et le type de licence d'un licencié",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
          ],
          response: '{ "billing_up_to_date": true, "license_type": "premium" }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_cards_version&email={email}',
          description: "Récupérer la version actuelle du fichier de puces d'un licencié",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
          ],
          response: '{ "version": 3, "updated_at": "2024-01-15T10:30:00Z" }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_patterns&email={email}',
          description: 'Récupérer tous les modèles par défaut ainsi que les modèles appartenant au licencié.',
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
          ],
          response: '{ "patterns": [{ "id": 1, "name": "Default Pattern", "game_type": "taghunter", "version": "1.0", "is_default": true, "owner_type": "admin", "pattern_uniqid": "pat_abc123", "pattern_slug": "default-pattern", "description": null, "created_at": "2024-01-15T10:30:00Z" }], "count": 1 }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_cards&email={email}',
          description: "Récupérer la liste complète des puces d'un licencié, lue depuis son dernier fichier CSV",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
          ],
          response: '{ "cards": [{ "key_name": "Tag Alpha", "color": "#FF0000", "key_number": "1", "id": "card_001" }], "version": 3, "count": 150 }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_on_demand_cards&email={email}',
          description: 'Récupérer toutes les puces à la demande actives attribuées à un licencié (hors attributions expirées)',
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
          ],
          response: '{ "cards": [{ "id": "uuid", "pool_card_id": "uuid", "end_date": "2025-12-31", "assigned_at": "2024-01-15T10:30:00Z", "key_name": "Tag Alpha", "color": "#FF0000", "key_number": "1", "card_id": "card_001" }], "count": 5 }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=get_user_data_update&email={email}',
          description: "Endpoint agrégé qui renvoie toutes les données dont un client a besoin pour vérifier les mises à jour : scénarios publiés (personnalisés + produits), modèles par défaut et personnalisés, version des puces, indicateur de puces à la demande et statut de facturation. Conçu pour être appelé au lancement de l'app ou à la synchronisation.",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: "Adresse e-mail du licencié ou de l'administrateur" },
          ],
          response: '{ "custom_scenarios": [{ "title": "My Scenario", "uniqid": "scenario_abc123", "version": "1.2", "game_type": "taghunter" }], "product_scenarios": [{ "title": "Product Scenario", "uniqid": "scenario_def456", "version": "2.0", "game_type": "taghunter" }], "default_patterns": [{ "name": "Default Pattern", "game_type": "taghunter", "version": "1.0", "pattern_uniqid": "pattern_abc123" }], "custom_patterns": [{ "name": "My Pattern", "game_type": "taghunter", "version": "1.0", "pattern_uniqid": "pattern_def456" }], "cards_version": 3, "has_on_demand_cards": true, "billing_up_to_date": true, "license_type": "premium" }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=download_pattern&email={email}&pattern_uniqid={pattern_uniqid}',
          description: "Télécharger toutes les données d'un modèle par pattern_uniqid. Renvoie le JSON pattern_data complet. L'accès est accordé pour les modèles par défaut (tous les utilisateurs) et pour les modèles personnalisés appartenant au licencié demandeur.",
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: "Adresse e-mail du licencié ou de l'administrateur" },
            { name: 'pattern_uniqid', type: 'string', description: 'Identifiant unique du modèle à télécharger' },
          ],
          response: '{ "name": "My Pattern", "game_type": "taghunter", "version": "1.0", "pattern_uniqid": "pattern_abc123", "pattern_slug": "my-pattern", "description": "...", "is_default": false, "pattern_data": { ... } }',
        },
        {
          method: 'GET',
          path: '/backend/api/playground.php?action=download_cards&email={email}&version={version}',
          description: 'Télécharger une version précise du fichier de puces du licencié, sous forme de tableau JSON. La version doit correspondre à une entrée existante dans les métadonnées des puces du licencié.',
          auth: false,
          playground: true,
          params: [
            { name: 'email', type: 'string', description: 'Adresse e-mail du licencié' },
            { name: 'version', type: 'integer', description: 'Numéro de version du fichier de puces à télécharger' },
          ],
          response: '{ "version": 3, "count": 150, "cards": [{ "key_name": "Tag Alpha", "color": "#FF0000", "key_number": "1", "id": "card_001" }] }',
        },
      ],
    },
    {
      title: 'Tableau de bord',
      icon: <Activity className="w-5 h-5" />,
      color: 'bg-emerald-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/dashboard.php?action=stats',
          description: 'Récupérer les statistiques du tableau de bord : licenciés, scénarios, stockage des médias et requêtes API',
          auth: true,
          response: '{ "clients": { "total": 25, "change": "+12%" }, "scenarios": { "total": 150, "change": "+8%" }, "storage": { "total": "2.5 GB", "change": "+15%" }, "apiRequests": { "total": 5000, "change": "+23%" } }',
        },
      ],
    },
    {
      title: 'Statistiques',
      icon: <Activity className="w-5 h-5" />,
      color: 'bg-pink-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/statistics.php?action=overview',
          description: "Récupérer la vue d'ensemble des statistiques : parties, licenciés et meilleurs résultats",
          auth: true,
          response: '{ "overview": { "total_games": 150, "unique_clients": 25, "avg_duration": 45.5, "completion_rate": 85.5 }, "games_per_day": [...], "top_scenarios": [...], "top_clients": [...] }',
        },
        {
          method: 'GET',
          path: '/backend/api/statistics.php?action=recent',
          description: 'Récupérer les dernières parties lancées, avec pagination',
          auth: true,
          params: [
            { name: 'limit', type: 'integer', description: 'Nombre de parties à renvoyer (par défaut : 50)' },
            { name: 'offset', type: 'integer', description: 'Décalage pour la pagination (par défaut : 0)' },
          ],
          response: '{ "games": [...], "total": 150, "limit": 50, "offset": 0 }',
        },
      ],
    },
    {
      title: 'Journaux',
      icon: <Activity className="w-5 h-5" />,
      color: 'bg-orange-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/logs.php?action=list',
          description: 'Récupérer les journaux API avec pagination et paramètres de requête',
          auth: true,
          params: [
            { name: 'limit', type: 'integer', description: 'Nombre de journaux à renvoyer (par défaut : 100)' },
            { name: 'offset', type: 'integer', description: 'Décalage pour la pagination (par défaut : 0)' },
          ],
          response: '{ "logs": [{ "timestamp": "2024-01-15T10:30:00Z", "endpoint": "clients", "method": "POST", "action": "create", "user_id": 1, "ip": "127.0.0.1", "user_agent": "Mozilla/5.0...", "data": { "email": "test@example.com" }, "response": { "success": true }, "status_code": 200 }], "total": 500, "limit": 100, "offset": 0 }',
        },
        {
          method: 'POST',
          path: '/backend/api/logs.php?action=clear',
          description: 'Effacer tous les journaux',
          auth: true,
          response: '{ "success": true, "message": "Logs cleared successfully" }',
        },
      ],
    },
    {
      title: 'Utilitaires',
      icon: <FileJson className="w-5 h-5" />,
      color: 'bg-teal-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/check_email.php?email={email}',
          description: "Vérifier si l'e-mail existe et déterminer le type d'utilisateur (licencié ou administrateur)",
          auth: false,
          creator: true,
          params: [{ name: 'email', type: 'string', description: 'Adresse e-mail à vérifier' }],
          response: '{ "data": { "exists": true, "is_admin": false, "client_id": 123 } }',
        },
      ],
    },
    {
      title: 'Configuration par défaut',
      icon: <Settings className="w-5 h-5" />,
      color: 'bg-gray-500',
      endpoints: [
        {
          method: 'POST',
          path: '/backend/api/default_config.php?action=create',
          description: 'Créer ou mettre à jour une configuration par défaut (administrateurs uniquement)',
          auth: true,
          body: [
            { name: 'user_email', type: 'string', description: "E-mail de l'administrateur pour vérification (obligatoire)" },
            { name: 'meta', type: 'string', description: 'Nom de la métadonnée de configuration (obligatoire, unique)' },
            { name: 'version', type: 'integer', description: 'Numéro de version de la configuration (obligatoire)' },
            { name: 'value', type: 'JSON', description: 'Valeur de la configuration, en objet ou tableau JSON (obligatoire)' },
          ],
          response: '{ "success": true, "meta": "app_config", "version": 1, "action": "created" }',
        },
        {
          method: 'GET',
          path: '/backend/api/default_config.php?action=get&meta={meta}',
          description: 'Récupérer une configuration par son nom meta, ou toutes les configurations si meta est omis (administrateurs uniquement)',
          auth: true,
          params: [{ name: 'meta', type: 'string', description: 'Nom de la métadonnée de configuration (facultatif)' }],
          response: '{ "success": true, "config": { "id": "uuid", "meta": "app_config", "value": { "key": "value" }, "version": 1, "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'DELETE',
          path: '/backend/api/default_config.php?action=delete',
          description: 'Supprimer une configuration par défaut par son nom meta (administrateurs uniquement)',
          auth: true,
          body: [
            { name: 'meta', type: 'string', description: 'Nom de la métadonnée de configuration (obligatoire)' },
          ],
          response: '{ "success": true, "message": "Configuration deleted" }',
        },
      ],
    },
    {
      title: 'Modèles',
      icon: <Package className="w-5 h-5" />,
      color: 'bg-violet-500',
      endpoints: [
        {
          method: 'GET',
          path: '/backend/api/patterns.php?action=list',
          description: 'Récupérer tous les modèles (les administrateurs voient tout, les licenciés voient les modèles par défaut + les leurs)',
          auth: true,
          params: [
            { name: 'game_type', type: 'string', description: 'Filtrer par type de jeu (facultatif)' },
          ],
          response: '{ "data": [{ "id": 1, "name": "Pattern Name", "description": "Pattern description", "game_type": "TagHunter", "pattern_data": "{}", "is_default": true, "owner_type": "admin", "owner_id": 1, "created_by_email": "admin@example.com", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" }] }',
        },
        {
          method: 'GET',
          path: '/backend/api/patterns.php?action=get&id={id}',
          description: 'Récupérer un modèle par son ID',
          auth: true,
          params: [
            { name: 'id', type: 'integer', description: 'ID du modèle (obligatoire)' },
          ],
          response: '{ "data": { "id": 1, "name": "Pattern Name", "description": "Pattern description", "game_type": "TagHunter", "pattern_data": "{}", "is_default": true, "owner_type": "admin", "owner_id": 1, "created_by_email": "admin@example.com", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/patterns.php?action=upload',
          description: "Enregistrer / publier un modèle depuis l'éditeur de modèles. Connexion obligatoire (X-Auth-Token) : propriétaire et e-mail viennent du jeton ; un licencié ne peut modifier que ses propres modèles et ne peut pas créer de modèle par défaut.",
          auth: true,
          creator: true,
          body: [
            { name: 'email', type: 'string', description: "Ignoré pour l'authentification, conservé dans les journaux (facultatif)" },
            { name: 'name', type: 'string', description: 'Nom du modèle (obligatoire)' },
            { name: 'game_type', type: 'string', description: 'Type de jeu (obligatoire)' },
            { name: 'version', type: 'string', description: 'Version du modèle (obligatoire)' },
            { name: 'pattern_data', type: 'JSON', description: 'Données JSON du modèle (obligatoire)' },
            { name: 'is_default', type: 'boolean', description: 'Définir le modèle par défaut / disponible pour tous (facultatif)' },
          ],
          response: '{ "success": true, "data": { "id": 1, "name": "Pattern Name", "description": null, "game_type": "TagHunter", "version": "1.0", "pattern_data": "{}", "is_default": false, "owner_type": "client", "owner_id": 5, "created_by_email": "client@example.com", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'POST',
          path: '/backend/api/patterns.php?action=create',
          description: 'Créer un modèle (utilisateurs authentifiés)',
          auth: true,
          body: [
            { name: 'name', type: 'string', description: 'Nom du modèle (obligatoire)' },
            { name: 'game_type', type: 'string', description: 'Type de jeu (obligatoire)' },
            { name: 'pattern_data', type: 'JSON', description: 'Données JSON du modèle (obligatoire)' },
            { name: 'description', type: 'string', description: 'Description du modèle (facultatif)' },
            { name: 'is_default', type: 'boolean', description: 'Définir le modèle par défaut (administrateurs uniquement, facultatif)' },
          ],
          response: '{ "success": true, "data": { "id": 1, "name": "Pattern Name", "description": "Pattern description", "game_type": "TagHunter", "pattern_data": "{}", "is_default": false, "owner_type": "admin", "owner_id": 1, "created_by_email": "admin@example.com", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T10:30:00Z" } }',
        },
        {
          method: 'PUT',
          path: '/backend/api/patterns.php?action=update&id={id}',
          description: 'Mettre à jour un modèle existant (propriétaire ou administrateur uniquement)',
          auth: true,
          params: [
            { name: 'id', type: 'integer', description: 'ID du modèle (obligatoire)' },
          ],
          body: [
            { name: 'name', type: 'string', description: 'Nom du modèle (facultatif)' },
            { name: 'game_type', type: 'string', description: 'Type de jeu (facultatif)' },
            { name: 'pattern_data', type: 'JSON', description: 'Données JSON du modèle (facultatif)' },
            { name: 'description', type: 'string', description: 'Description du modèle (facultatif)' },
            { name: 'is_default', type: 'boolean', description: 'Définir le modèle par défaut (administrateurs uniquement, facultatif)' },
          ],
          response: '{ "success": true, "data": { "id": 1, "name": "Updated Pattern", "description": "Updated description", "game_type": "TagHunter", "pattern_data": "{}", "is_default": false, "owner_type": "admin", "owner_id": 1, "created_by_email": "admin@example.com", "created_at": "2024-01-15T10:30:00Z", "updated_at": "2024-01-15T11:00:00Z" } }',
        },
        {
          method: 'DELETE',
          path: '/backend/api/patterns.php?action=delete&id={id}',
          description: 'Supprimer un modèle (propriétaire ou administrateur uniquement)',
          auth: true,
          params: [
            { name: 'id', type: 'integer', description: 'ID du modèle (obligatoire)' },
          ],
          response: '{ "success": true, "message": "Pattern deleted successfully" }',
        },
      ],
    },
  ];

  const getMethodColor = (method: string) => {
    switch (method) {
      case 'GET':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'POST':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'PUT':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'DELETE':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const toggleEndpoint = (path: string) => {
    setExpandedEndpoint(expandedEndpoint === path ? null : path);
  };

  return (
    <div className="max-w-7xl mx-auto p-8">
      {/* Top-level tab switch: conceptual guides vs the endpoint reference. */}
      <div className="border-b border-gray-200 mb-8">
        <div className="flex gap-1">
          <button
            onClick={() => setDocTab('guides')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              docTab === 'guides'
                ? 'border-gray-900 text-gray-900'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Guides
          </button>
          <button
            onClick={() => setDocTab('reference')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              docTab === 'reference'
                ? 'border-gray-900 text-gray-900'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <Code className="w-4 h-4" />
            Référence API
          </button>
        </div>
      </div>

      {docTab === 'guides' && (
        <>
          {/* Sub-nav: each guide is a tall block on its own, so we let the
              reader pick one rather than stack them. */}
          <div className="flex flex-wrap gap-2 mb-8">
            <GuidePickerButton
              active={guideKey === 'deployment'}
              onClick={() => setGuideKey('deployment')}
              icon={<Rocket className="w-4 h-4" />}
              label="Déploiement et versions"
            />
            <GuidePickerButton
              active={guideKey === 'go-deployment'}
              onClick={() => setGuideKey('go-deployment')}
              icon={<UploadCloud className="w-4 h-4" />}
              label="Déploiement de Tag Hunter GO"
            />
            <GuidePickerButton
              active={guideKey === 'android-reader'}
              onClick={() => setGuideKey('android-reader')}
              icon={<Smartphone className="w-4 h-4" />}
              label="Tester le lecteur SI Android"
            />
          </div>
          {guideKey === 'deployment' && <DeploymentGuide onNavigate={onNavigate} />}
          {guideKey === 'go-deployment' && <GoDeploymentGuide onNavigate={onNavigate} />}
          {guideKey === 'android-reader' && <AndroidReaderTestingGuide />}
        </>
      )}

      {docTab === 'reference' && (
        <>
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 mb-2">
          <p className="text-gray-600 text-lg">
            Référence complète des endpoints de l'API d'administration TagHunter
          </p>
          <button
            onClick={scrollToPlayground}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-white rounded-lg text-sm font-medium transition-colors flex-shrink-0"
          >
            <Gamepad2 className="w-4 h-4" />
            Endpoints Playground
          </button>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
        <h2 className="font-semibold text-blue-900 mb-2 flex items-center gap-2">
          <Lock className="w-4 h-4" />
          Authentification
        </h2>
        <p className="text-blue-800 text-sm">
          Les endpoints marqués d'un cadenas exigent une authentification par cookie de session. Ajoutez{' '}
          <code className="bg-blue-100 px-2 py-0.5 rounded">credentials: 'include'</code> aux requêtes fetch.
        </p>
      </div>

      <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 mb-4">
        <h2 className="font-semibold text-orange-900 mb-2 flex items-center gap-2">
          <Wrench className="w-4 h-4" />
          Endpoints Taghunter Creator
        </h2>
        <p className="text-orange-800 text-sm">
          Les endpoints marqués du badge <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 border border-orange-300">
            <Wrench className="w-3 h-3" />
            Creator
          </span> sont conçus spécialement pour l'application Taghunter Creator.
          Ces endpoints utilisent une authentification par e-mail au lieu des cookies de session et renvoient des réponses standardisées avec les champs <code className="bg-orange-100 px-2 py-0.5 rounded">success</code>, <code className="bg-orange-100 px-2 py-0.5 rounded">data</code> et <code className="bg-orange-100 px-2 py-0.5 rounded">message</code>.
        </p>
      </div>

      <div className="bg-cyan-50 border border-cyan-200 rounded-lg p-4 mb-8">
        <h2 className="font-semibold text-cyan-900 mb-2 flex items-center gap-2">
          <Gamepad2 className="w-4 h-4" />
          Endpoints Taghunter Playground
        </h2>
        <p className="text-cyan-800 text-sm">
          Les endpoints marqués du badge <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-cyan-100 text-cyan-800 border border-cyan-300">
            <Gamepad2 className="w-3 h-3" />
            Playground
          </span> sont conçus pour l'application mobile Taghunter Playground.
          Ces endpoints sont publics (sans session) et identifient les utilisateurs par leur adresse e-mail. Ils fournissent toutes les données dont l'app a besoin : scénarios, modèles, mises en page, puces et statut de facturation.
        </p>
      </div>

      {apiSections.map((section, sectionIdx) => (
        <div
          key={sectionIdx}
          id={`section-${section.title.toLowerCase().replace(/\s+/g, '-')}`}
          className="mb-12"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className={`${section.color} p-2 rounded-lg text-white`}>
              {section.icon}
            </div>
            <h2 className="text-2xl font-bold text-gray-900">{section.title}</h2>
          </div>

          <div className="space-y-4">
            {section.endpoints.map((endpoint, endpointIdx) => {
              const isExpanded = expandedEndpoint === `${sectionIdx}-${endpointIdx}`;
              return (
                <div
                  key={endpointIdx}
                  className="bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-shadow overflow-hidden"
                >
                  <div
                    className="p-4 cursor-pointer"
                    onClick={() => toggleEndpoint(`${sectionIdx}-${endpointIdx}`)}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`px-3 py-1 rounded border font-mono text-xs font-semibold ${getMethodColor(
                          endpoint.method
                        )}`}
                      >
                        {endpoint.method}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <code className="text-sm font-mono text-gray-700 break-all">
                            {endpoint.path}
                          </code>
                          {endpoint.auth && (
                            <Lock className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          )}
                          {endpoint.creator && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 border border-orange-300 flex-shrink-0">
                              <Wrench className="w-3 h-3" />
                              Creator
                            </span>
                          )}
                          {endpoint.playground && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-cyan-100 text-cyan-800 border border-cyan-300 flex-shrink-0">
                              <Gamepad2 className="w-3 h-3" />
                              Playground
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600">{endpoint.description}</p>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-gray-200 p-4 bg-gray-50 space-y-4">
                      {endpoint.params && endpoint.params.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-gray-900 mb-2 text-sm">
                            Paramètres de requête
                          </h4>
                          <div className="bg-white rounded border border-gray-200 overflow-hidden">
                            {endpoint.params.map((param, idx) => (
                              <div
                                key={idx}
                                className={`p-3 ${
                                  idx !== 0 ? 'border-t border-gray-200' : ''
                                }`}
                              >
                                <div className="flex items-baseline gap-2 mb-1">
                                  <code className="font-mono text-sm font-semibold text-gray-900">
                                    {param.name}
                                  </code>
                                  <span className="text-xs text-gray-500 font-mono">
                                    {param.type}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-600">{param.description}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {endpoint.body && endpoint.body.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-gray-900 mb-2 text-sm">
                            Corps de la requête
                          </h4>
                          <div className="bg-white rounded border border-gray-200 overflow-hidden mb-3">
                            {endpoint.body.map((field, idx) => (
                              <div
                                key={idx}
                                className={`p-3 ${
                                  idx !== 0 ? 'border-t border-gray-200' : ''
                                }`}
                              >
                                <div className="flex items-baseline gap-2 mb-1">
                                  <code className="font-mono text-sm font-semibold text-gray-900">
                                    {field.name}
                                  </code>
                                  <span className="text-xs text-gray-500 font-mono">
                                    {field.type}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-600">{field.description}</p>
                              </div>
                            ))}
                          </div>
                          <div>
                            <h5 className="font-medium text-gray-700 mb-2 text-xs">Exemple de corps de requête :</h5>
                            <pre className="bg-gray-900 text-gray-100 p-4 rounded text-xs font-mono overflow-x-auto">
                              {JSON.stringify(
                                Object.fromEntries(
                                  endpoint.body.map(field => {
                                    if (field.type === 'string') return [field.name, 'example_string'];
                                    if (field.type === 'integer') return [field.name, 1];
                                    if (field.type === 'boolean') return [field.name, true];
                                    if (field.type === 'JSON string') return [field.name, '{"key": "value"}'];
                                    if (field.type === 'file') return [field.name, '(binary file data)'];
                                    return [field.name, 'example_value'];
                                  })
                                ),
                                null,
                                2
                              )}
                            </pre>
                          </div>
                        </div>
                      )}

                      {endpoint.response && (
                        <div>
                          <h4 className="font-semibold text-gray-900 mb-2 text-sm">
                            Réponse en cas de succès (200)
                          </h4>
                          <pre className="bg-gray-900 text-green-100 p-4 rounded text-xs font-mono overflow-x-auto border-2 border-green-600">
                            {(() => {
                              try {
                                return JSON.stringify(JSON.parse(endpoint.response), null, 2);
                              } catch {
                                return endpoint.response;
                              }
                            })()}
                          </pre>
                        </div>
                      )}

                      <div>
                        <h4 className="font-semibold text-gray-900 mb-2 text-sm">
                          Exemple cURL
                        </h4>
                        <pre className="bg-gray-900 text-blue-100 p-4 rounded text-xs font-mono overflow-x-auto">
                          {`curl -X ${endpoint.method} '${window.location.origin}${endpoint.path}' \\
  -H 'Content-Type: application/json'${endpoint.auth ? " \\\n  --cookie 'PHPSESSID=your_session_id'" : ''}${
                            endpoint.body && endpoint.body.length > 0
                              ? ` \\\n  -d '${JSON.stringify(
                                  Object.fromEntries(
                                    endpoint.body.map(field => {
                                      if (field.type === 'string') return [field.name, 'example_string'];
                                      if (field.type === 'integer') return [field.name, 1];
                                      if (field.type === 'boolean') return [field.name, true];
                                      return [field.name, 'example_value'];
                                    })
                                  )
                                )}'`
                              : ''
                          }`}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 mt-12">
        <h2 className="font-semibold text-gray-900 mb-3">Réponses d'erreur</h2>
        <p className="text-gray-700 mb-4 text-sm">
          Tous les endpoints peuvent renvoyer des erreurs au format suivant :
        </p>
        <pre className="bg-gray-900 text-gray-100 p-4 rounded text-xs font-mono">
          {JSON.stringify({ error: 'Error message description' }, null, 2)}
        </pre>
        <div className="mt-4 space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="font-mono bg-gray-200 px-2 py-0.5 rounded">400</span>
            <span className="text-gray-700">Requête invalide - Paramètres incorrects</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono bg-gray-200 px-2 py-0.5 rounded">401</span>
            <span className="text-gray-700">Non autorisé - Authentification requise</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono bg-gray-200 px-2 py-0.5 rounded">404</span>
            <span className="text-gray-700">Introuvable - La ressource n'existe pas</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono bg-gray-200 px-2 py-0.5 rounded">405</span>
            <span className="text-gray-700">Méthode non autorisée - Mauvaise méthode HTTP</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono bg-gray-200 px-2 py-0.5 rounded">500</span>
            <span className="text-gray-700">Erreur serveur - Erreur interne du serveur</span>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Guides tab: how TagHunter ships to production and how playground versions
// are cut. App-release scope only (studio web deploy + playground builds).
// ---------------------------------------------------------------------------

function GuideSection({
  icon,
  color,
  title,
  children,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-10">
      <div className="flex items-center gap-3 mb-4">
        <div className={`${color} p-2 rounded-lg text-white`}>{icon}</div>
        <h3 className="text-xl font-bold text-gray-900">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-semibold flex items-center justify-center">
        {n}
      </span>
      <div className="flex-1 text-sm text-gray-700 space-y-2 pt-0.5">{children}</div>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return (
    <code className="bg-gray-100 text-gray-800 px-1.5 py-0.5 rounded text-[0.8em] font-mono break-all">
      {children}
    </code>
  );
}

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-xs font-mono overflow-x-auto whitespace-pre">
      {children}
    </pre>
  );
}

function DeploymentGuide({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <Rocket className="w-7 h-7 text-gray-700" />
        <h2 className="text-2xl font-bold text-gray-900">Déploiement et versions</h2>
      </div>
      <p className="text-gray-600 mb-8 max-w-3xl">
        Comment TagHunter part en production. L'app web Studio et l'app Playground suivent deux modèles
        de publication très différents - lisez d'abord les notions, puis passez à la procédure qui
        correspond à ce que vous livrez.
      </p>

      {/* Concepts */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 mb-10">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <FileJson className="w-4 h-4" />
          Notions à connaître d'abord
        </h3>
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            <strong>App web Studio (cet admin) - sans numéro de version.</strong> Ce qui est en ligne,
            ce sont simplement les fichiers présents sur le serveur. On livre en compilant en local puis
            en téléversant le résultat. C'est du déploiement continu, fait à la main.
          </li>
          <li>
            <strong>App Playground (desktop + mobile) - versionnée en semver.</strong> La version se
            trouve dans <Mono>taghunter_playground/src-tauri/tauri.conf.json</Mono> (<Mono>version</Mono>, ex.{' '}
            <Mono>1.1.0</Mono>). Chaque build est une version distincte, suivie dans l'onglet{' '}
            <strong>Versions</strong>.
          </li>
          <li>
            <strong>« latest ».</strong> Une seule version par plateforme est marquée latest - c'est le
            build que la mise à jour automatique propose à tout le monde.
          </li>
          <li>
            <strong>Version minimale prise en charge (le « plancher »).</strong> Un blocage strict : tout
            client plus ancien que le plancher doit se mettre à jour avant de pouvoir fonctionner. À
            relever uniquement pour des changements incompatibles.
          </li>
          <li>
            <strong>Signature de mise à jour.</strong> Chaque build desktop est livré avec un fichier{' '}
            <Mono>.sig</Mono>. L'app le vérifie avec la clé publique intégrée à{' '}
            <Mono>tauri.conf.json</Mono> : seuls les builds que vous avez signés peuvent s'installer.
          </li>
        </ul>
      </div>

      {/* The floor, in depth */}
      <div className="bg-rose-50 border border-rose-200 rounded-lg p-5 mb-10">
        <h3 className="font-semibold text-rose-900 mb-3 flex items-center gap-2">
          <Lock className="w-4 h-4" />
          « Minimum pris en charge (plancher) » - à quoi ça sert
        </h3>
        <p className="text-sm text-rose-900/90 mb-3">
          La colonne <strong>Plancher</strong> de l'onglet Versions indique la <strong>plus ancienne
          version de Playground encore autorisée à fonctionner</strong>. Toute app installée dont la
          version est <em>inférieure</em> au plancher est bloquée et doit se mettre à jour avant de
          pouvoir faire quoi que ce soit - contrairement à une mise à jour normale, qui est simplement{' '}
          <em>proposée</em>.
        </p>
        <ul className="space-y-2 text-sm text-rose-900/90 list-disc list-inside mb-3">
          <li>
            <strong>La ligne latest de chaque plateforme fixe le plancher actif.</strong> Chaque version
            porte son propre <Mono>min_supported_version</Mono>, mais celui qui s'applique pour un{' '}
            <Mono>target/arch</Mono> donné est le plancher de son build <strong>latest</strong>.
          </li>
          <li>
            <strong>Comment il est appliqué.</strong> Au lancement, l'app appelle l'action <Mono>check</Mono> de{' '}
            <Mono>playground_update.php</Mono>, qui renvoie toujours le manifeste (plancher compris). Si
            la version du client est inférieure, l'écran de mise à jour s'affiche en blocage strict ; les
            clients mobiles sont plutôt redirigés vers le store.
          </li>
          <li>
            <strong>Plancher ou version.</strong> « Version » est le build que vous téléversez ;
            « Plancher » est la plus ancienne version encore tolérée sur le terrain. Ce sont deux champs
            indépendants.
          </li>
          <li>
            <strong>La valeur par défaut <Mono>0.0.0</Mono> ne bloque personne</strong> - tous les clients
            peuvent continuer à fonctionner. C'est la bonne valeur pour une version ordinaire.
          </li>
          <li>
            <strong>Quand le relever.</strong> Uniquement quand un ancien build est réellement cassé ou
            incompatible (changement incompatible de synchro / authentification / migration de base) et
            que vous voulez <em>imposer</em> le nouveau build à tous les opérateurs plutôt que simplement
            le proposer. Un plancher relevé bloque quiconque ne peut pas mettre à jour sur le moment :
            réservez-le, en connaissance de cause, aux changements incompatibles.
          </li>
        </ul>
        <p className="text-sm text-rose-900/90">
          Définissez-le à la publication via le champ <strong>Minimum pris en charge (plancher)</strong>,
          ou plus tard avec le bouton <strong>Plancher</strong> de n'importe quelle ligne de version. Il
          doit être au format semver (<Mono>x.y.z</Mono>).
        </p>
      </div>

      {/* Runbook 1 - studio web deploy */}
      <GuideSection
        icon={<Server className="w-5 h-5" />}
        color="bg-blue-500"
        title="Déployer l'app web Studio"
      >
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 mb-4">
          <h4 className="font-semibold text-emerald-900 mb-2 flex items-center gap-2 text-sm">
            <Server className="w-4 h-4" />
            Déploiement scripté (SSH vers SiteGround)
          </h4>
          <p className="text-sm text-emerald-800 mb-3">
            <Mono>scripts/deploy.mjs</Mono> vérifie les types, compile, compare chaque fichier avec le
            serveur en ligne (md5 via SSH) et ne téléverse que ce qui a changé. Les nouvelles migrations{' '}
            <Mono>.sql</Mono> sont téléversées et exécutées <strong>avant</strong> le PHP qui en a besoin.
            Il ne touche jamais aux chemins de l'encadré rouge ci-dessous et ne supprime jamais de
            fichiers sur le serveur. L'hôte, la racine web et la liste des chemins intouchables sont dans{' '}
            <Mono>scripts/deploy.config.json</Mono> ; la clé SSH se configure une fois pour toutes dans
            SiteGround → SSH Keys Manager.
          </p>
          <CodeBlock>{`npm run deploy                      # dry run: lists new/changed files + migrations
npm run deploy -- --apply           # deploy
npm run deploy -- --apply --paths backend/api/clients.php   # just some files`}</CodeBlock>
          <p className="text-sm text-emerald-800 mt-3">Les étapes manuelles ci-dessous restent valables si SSH n'est pas disponible.</p>
        </div>

        <div className="space-y-4 mb-4">
          <Step n={1}>
            <p>
              <strong>Compiler le frontend.</strong> Depuis <Mono>studio-taghunter/</Mono>, lancez{' '}
              <Mono>npm run build</Mono>. Vite écrit le bundle de production dans <Mono>dist/</Mono>.
              Le build charge automatiquement <Mono>.env.production</Mono> (qui remplace le{' '}
              <Mono>.env</Mono> de dev), lequel garde <Mono>VITE_API_BASE_URL</Mono> et{' '}
              <Mono>VITE_MEDIA_BASE_URL</Mono> <em>relatives</em> : l'API et les médias héritent ainsi
              de l'origine et du protocole de la page.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Téléverser en SFTP.</strong> Copiez le <em>contenu</em> de <Mono>dist/</Mono> à la
              racine web, et tout PHP modifié sous <Mono>backend/</Mono> au chemin correspondant sur le
              serveur. L'arborescence du serveur reflète celle du dépôt : frontend compilé à la racine,{' '}
              <Mono>backend/</Mono> à côté (l'API reste donc à <Mono>/backend/api</Mono>).
            </p>
          </Step>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
          <h4 className="font-semibold text-amber-900 mb-2 flex items-center gap-2 text-sm">
            <AlertTriangle className="w-4 h-4" />
            Compiler pour la prod avec des URL RELATIVES - ne livrez pas un build de dev
          </h4>
          <p className="text-sm text-amber-800 mb-2">
            Les variables d'environnement <Mono>VITE_*</Mono> sont <strong>intégrées au JS au moment du
            build</strong>, pas lues à l'exécution - modifier <Mono>.env</Mono> sur le <em>serveur</em>{' '}
            n'a donc aucun effet sur un bundle déjà compilé. Si vous compilez avec le <Mono>.env</Mono> de
            dev (qui fait pointer <Mono>VITE_MEDIA_BASE_URL</Mono> vers l'hôte local{' '}
            <Mono>studio.taghunter.test</Mono>), les images de prod pointent vers cet hôte et échouent
            avec <Mono>ERR_SSL_PROTOCOL_ERROR</Mono> dès que l'URL <Mono>http://</Mono> est convertie en{' '}
            <Mono>https://</Mono>.
          </p>
          <ul className="text-sm text-amber-800 space-y-1 list-disc list-inside">
            <li>
              <Mono>.env.production</Mono> contient les valeurs de prod (les deux URL relatives) et est
              chargé automatiquement par <Mono>npm run build</Mono>. Laissez{' '}
              <Mono>VITE_MEDIA_BASE_URL</Mono> vide pour que les URL des médias soient relatives à la
              racine (<Mono>/media/&lt;uniqid&gt;/file.png</Mono>).
            </li>
            <li>
              C'est un fichier utilisé <em>au build</em> - <strong>ne le téléversez pas</strong> sur le
              serveur (il n'y a aucun effet). Seul le <Mono>dist/</Mono> produit compte.
            </li>
            <li>
              Après le déploiement d'un nouveau bundle, faites un rechargement forcé{' '}
              (<Mono>Ctrl+Shift+R</Mono>) pour vider l'ancien JS en cache.
            </li>
          </ul>
        </div>

        <div className="space-y-4 mb-4">
          <Step n={3}>
            <p>
              <strong>Appliquer les changements de base de données.</strong> Côté PHP, les migrations ne
              sont pas suivies par déploiement, mais chaque fichier sous{' '}
              <Mono>backend/database/*.sql</Mono> est écrit pour être <em>idempotent</em> -{' '}
              <Mono>CREATE TABLE IF NOT EXISTS</Mono>, <Mono>ALTER</Mono> conditionnés par{' '}
              <Mono>INFORMATION_SCHEMA</Mono> et <Mono>INSERT ... ON DUPLICATE KEY</Mono> - : relancer
              une migration déjà appliquée ne fait rien. Vous pouvez soit exécuter le nouveau{' '}
              <Mono>.sql</Mono> concerné dans phpMyAdmin, soit tout appliquer d'un coup avec le script
              ci-dessous. (Contrairement à Playground, dont le schéma SQLite est géré par des migrations
              sqlx suivies.)
            </p>
          </Step>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
          <h4 className="font-semibold text-blue-900 mb-2 flex items-center gap-2 text-sm">
            <Server className="w-4 h-4" />
            Migrer toute la base en une fois
          </h4>
          <p className="text-sm text-blue-800 mb-3">
            <Mono>backend/apply_all_migrations.php</Mono> parcourt toutes les migrations dans l'ordre
            (schéma de base d'abord) et exécute chaque instruction en tolérant les erreurs - les erreurs
            signalées sont presque toujours d'inoffensifs messages « déjà appliqué ». Lancez-le depuis le
            shell du serveur (le script de déploiement le fait). L'accès par le navigateur ne fonctionne
            que si le serveur possède un <Mono>backend/config/migrate_token.php</Mono> (prod
            uniquement, jamais dans git) qui renvoie un long secret.
          </p>
          <CodeBlock>{`# over SSH, from the web root
php backend/apply_all_migrations.php                       # every migration (idempotent)
php backend/apply_all_migrations.php --only=a.sql,b.sql    # just these files

# --drops  also runs the destructive scenarios column drops (verify empty first)
# --seeds  also runs the idempotent team-name + recovery-code seeds
# browser fallback: /backend/apply_all_migrations.php?token=SECRET[&only=a.sql]`}</CodeBlock>
          <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside mt-3">
            <li>
              <strong>Les suppressions destructives sont à activer explicitement.</strong> Les deux
              suppressions de colonnes du refactor des scénarios (<Mono>drop_game_meta</Mono> /{' '}
              <Mono>drop_media_url</Mono>) ne s'exécutent qu'avec <Mono>&amp;drops=1</Mono>, car{' '}
              <Mono>DROP COLUMN</Mono> est irréversible - vérifiez d'abord que les colonnes sont vides en
              prod.
            </li>
            <li>
              <strong>Certaines tables se créent seules.</strong> <Mono>report_layouts</Mono>,{' '}
              <Mono>recovery_codes</Mono>, <Mono>team_name_pools</Mono> et{' '}
              <Mono>on_demand_cards</Mono> se créent au premier appel API via{' '}
              <Mono>ensureTables()</Mono> : aucune migration manuelle n'est nécessaire.
            </li>
            <li>
              <strong>Sauvegardez d'abord</strong> (phpMyAdmin → Exporter) avant un gros lot. Le script
              prend aussi un instantané de <Mono>client_cards</Mono> et restaure toute puce supprimée par
              une migration.
            </li>
          </ul>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <h4 className="font-semibold text-red-900 mb-2 flex items-center gap-2 text-sm">
            <AlertTriangle className="w-4 h-4" />
            Ne jamais écraser ces éléments - ils contiennent des données de production ou une config propre à la prod
          </h4>
          <ul className="text-sm text-red-800 space-y-1 list-disc list-inside">
            <li>
              <Mono>media/</Mono> - médias téléversés des scénarios (doit <strong>exister</strong> à la
              racine web et être <strong>accessible en écriture par l'utilisateur du serveur web</strong> -
              l'import/le téléversement de scénario y crée <Mono>media/&lt;uniqid&gt;/</Mono> ; un
              dossier <Mono>media/</Mono> absent ou en lecture seule provoque l'erreur &ldquo;Failed to
              create media dir&rdquo;)
            </li>
            <li>
              <Mono>cards/</Mono> - fichiers CSV de puces de chaque licencié
            </li>
            <li>
              <Mono>backend/releases/</Mono> - builds Playground téléversés
            </li>
            <li>
              <Mono>backend/config/database.php</Mono> et tout <Mono>.env</Mono> / <Mono>.htaccess</Mono> de prod
            </li>
          </ul>
          <p className="text-sm text-red-800 mt-2">
            Le script de déploiement les ignore (ainsi que <Mono>backend/storage/</Mono>,{' '}
            <Mono>backend/config/payments.php</Mono> et les scripts ponctuels{' '}
            <Mono>backend/apply_*.php</Mono>). À la main : configurez votre client SFTP pour les
            ignorer, ou ne téléversez que les fichiers modifiés.
          </p>
          <p className="text-sm text-red-800 mt-2">
            Écraser <Mono>backend/config/database.php</Mono> avec la copie locale est la panne de
            déploiement classique - cela livre la config Laragon par défaut (<Mono>root</Mono> / sans
            mot de passe) et la prod répond{' '}
            <Mono>Access denied for user 'root'@'localhost' (using password: NO)</Mono>. Pour corriger,
            remettez les identifiants de la base de prod dans ce fichier.
          </p>
        </div>
      </GuideSection>

      {/* Runbook 2 - playground desktop release */}
      <GuideSection
        icon={<Monitor className="w-5 h-5" />}
        color="bg-emerald-500"
        title="Publier une nouvelle version desktop de Playground"
      >
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 mb-4">
          <h4 className="font-semibold text-emerald-900 mb-2 flex items-center gap-2 text-sm">
            <UploadCloud className="w-4 h-4" />
            Publication scriptée (couvre les étapes 1 à 3)
          </h4>
          <p className="text-sm text-emerald-800 mb-3">
            Depuis <Mono>taghunter_playground/</Mono> : incrémente la version au-delà de{' '}
            <Mono>tauri.conf.json</Mono> et de la version la plus récente sur Studio, compile et signe,
            téléverse l'installeur + le <Mono>.sig</Mono> avec la branche git, la marque latest, puis
            vérifie ce qui est proposé aux appareils de ce canal. Le plancher actuel du canal est
            conservé sauf si vous passez <Mono>--floor</Mono>. Il faut un jeton administrateur de
            30 jours, enregistré hors du dépôt.
          </p>
          <CodeBlock>{`npm run studio:login -- --email you@example.com   # then: --code 123456
npm run release -- --channel test --devtools       # QA build (simulator, devtools)
npm run release -- --channel test --plain
npm run release -- --channel stable --plain --notes "…"
# --dry-run  --no-upload  --skip-build  --bump minor|none  --floor x.y.z`}</CodeBlock>
        </div>
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Incrémenter la version.</strong> Modifiez <Mono>version</Mono> dans{' '}
              <Mono>taghunter_playground/src-tauri/tauri.conf.json</Mono> avec le nouveau numéro semver{' '}
              (<Mono>x.y.z</Mono>). C'est le numéro auquel les clients se comparent.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Compiler et signer.</strong> La clé de signature doit être dans l'environnement
              pour que <Mono>tauri build</Mono> génère le <Mono>.sig</Mono> à côté de l'artefact :
            </p>
            <CodeBlock>{`# PowerShell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$HOME\\.tauri\\playground_updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""   # key was generated without a password
npm run tauri:build`}</CodeBlock>
          </Step>
          <Step n={3}>
            <p>
              <strong>Publier dans Studio.</strong> Ouvrez <strong>Versions → Nouvelle version desktop</strong>.
              Téléversez l'artefact de mise à jour et son <Mono>.sig</Mono>, renseignez la version, le
              plancher minimum pris en charge et les notes de version, puis marquez-la latest.
            </p>
          </Step>
          <Step n={4}>
            <p>
              <strong>Les clients se mettent à jour seuls</strong> au lancement suivant (ou via
              Paramètres → Mises à jour). Le manifeste interrogé par l'app est servi par{' '}
              <Mono>backend/api/playground_update.php</Mono> ; les artefacts sont stockés sous{' '}
              <Mono>backend/releases/</Mono>.
            </p>
          </Step>
        </div>
        <button
          onClick={() => onNavigate?.('releases')}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          <UploadCloud className="w-4 h-4" />
          Aller aux versions
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </GuideSection>

      {/* Runbook 3 - playground mobile release */}
      <GuideSection
        icon={<Smartphone className="w-5 h-5" />}
        color="bg-cyan-500"
        title="Publier une version mobile de Playground"
      >
        <p className="text-sm text-gray-700 mb-4">
          Les builds mobiles (Android / iOS) ne peuvent pas s'installer seuls - ils affichent les mêmes
          écrans de mise à jour mais redirigent vers le store au lieu de télécharger un artefact.
        </p>
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Publier le build sur le store</strong> (Google Play / App Store) comme d'habitude -
              cela se passe en dehors de Studio.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>L'enregistrer dans Studio.</strong> Ouvrez <strong>Versions → Nouvelle version Android (APK)</strong>{' '}
              et renseignez la version, la plateforme, l'URL du store, le plancher minimum pris en charge
              et les notes.
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Les clients obsolètes</strong> sont alors redirigés vers ce lien du store s'ils
              sont sous le plancher ou en retard sur latest.
            </p>
          </Step>
        </div>
      </GuideSection>

      {/* Caveats */}
      <GuideSection
        icon={<AlertTriangle className="w-5 h-5" />}
        color="bg-amber-500"
        title="Limites et points connus"
      >
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-4 text-sm text-amber-900">
          <div>
            <p className="font-semibold mb-1">La clé de mise à jour n'a pas de mot de passe.</p>
            <p>
              La clé de signature a été générée sans. Avant une vraie diffusion, régénérez-la{' '}
              <em>avec</em> un mot de passe (<Mono>tauri signer generate -p &lt;password&gt;</Mono>),
              mettez à jour <Mono>pubkey</Mono> dans <Mono>tauri.conf.json</Mono> et livrez ce build
              manuellement - la mise à jour automatique ne fonctionne qu'à partir d'un build qui contient
              déjà la nouvelle clé publique.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">
              <Mono>1.1.0</Mono> est le premier build capable de se mettre à jour.
            </p>
            <p>
              La <Mono>1.0.0</Mono> d'origine n'a pas le plugin de mise à jour et ne peut pas se mettre
              à jour seule ; les utilisateurs de la <Mono>1.0.0</Mono> doivent installer la{' '}
              <Mono>1.1.0</Mono> à la main. Tous les builds à partir de la <Mono>1.1.0</Mono> se mettent
              à jour seuls.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Pas encore signé au niveau du système d'exploitation.</p>
            <p>
              Windows SmartScreen et macOS Gatekeeper affichent un avertissement à la première
              installation et à chaque mise à jour. La signature de mise à jour Tauri prouve tout de
              même l'authenticité de l'artefact - le système ne reconnaît simplement pas l'éditeur.
              L'achat de certificats de signature de code est reporté à plus tard.
            </p>
          </div>
        </div>
      </GuideSection>

      <div className="flex items-start gap-2 text-xs text-gray-500 border-t border-gray-200 pt-4">
        <Database className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>
          Périmètre : publication des apps et déploiement web. Le versionnage du contenu (incréments
          de version des scénarios / modèles / mises en page / puces qui déclenchent la
          resynchronisation des clients) est un processus distinct, non traité ici.
        </p>
      </div>
    </div>
  );
}

function GoDeploymentGuide({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <Smartphone className="w-7 h-7 text-emerald-600" />
        <h2 className="text-2xl font-bold text-gray-900">Déploiement de Tag Hunter GO</h2>
      </div>
      <p className="text-gray-600 mb-8 max-w-3xl">
        Tag Hunter GO est la version sans matériel du type de jeu Mystery, jouée dans le navigateur
        du téléphone (PWA) - les joueurs saisissent un code court sur chaque panneau et touchent une
        lettre, sans lecteur RFID. Sa mise en production touche <strong>quatre</strong> éléments : la
        base de données de Studio, le backend PHP de Studio, le frontend de Studio et un{' '}
        <strong>site PWA séparé</strong> hébergé sur son propre domaine. Faites-les dans cet ordre.
      </p>

      {/* Concepts */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 mb-10">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <FileJson className="w-4 h-4" />
          Les éléments concernés
        </h3>
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            <strong>1 · Migration de la base.</strong> GO ajoute des colonnes à{' '}
            <Mono>scenarios</Mono>, <Mono>clients</Mono>, <Mono>client_scenarios</Mono> et{' '}
            <Mono>patterns</Mono>, plus deux nouvelles tables (<Mono>go_loads</Mono>, <Mono>go_scores</Mono>).
            Exécutez-la <strong>avant</strong> le PHP pour que le nouveau code n'interroge jamais une
            colonne manquante.
          </li>
          <li>
            <strong>2 · Backend PHP.</strong> Un nouveau <Mono>backend/api/go.php</Mono> (l'API
            publique de la PWA) plus de petites modifications de <Mono>clients.php</Mono>,{' '}
            <Mono>client_scenarios.php</Mono> et <Mono>patterns.php</Mono>. Se déploie exactement comme
            n'importe quel autre fichier backend de Studio.
          </li>
          <li>
            <strong>3 · Frontend de Studio.</strong> L'interface de création GO (option dans
            l'éditeur, accès GO des licenciés, groupe <strong>GO</strong> de la navigation admin) est
            livrée dans le bundle Studio habituel - aucune étape à part en dehors des habituels{' '}
            <Mono>npm run build</Mono> + téléversement.
          </li>
          <li>
            <strong>4 · La PWA GO - un site séparé.</strong> L'app joueur a son propre dépôt
            (<Mono>taghunter-go/</Mono>) et est hébergée sur son propre domaine (<Mono>go.taghunter.fr</Mono>),{' '}
            <em>pas</em> sous Studio. Elle communique avec <Mono>go.php</Mono> en cross-origin.
          </li>
        </ul>
      </div>

      {/* CORS note - the one non-obvious gotcha */}
      <div className="bg-rose-50 border border-rose-200 rounded-lg p-5 mb-10">
        <h3 className="font-semibold text-rose-900 mb-3 flex items-center gap-2">
          <Lock className="w-4 h-4" />
          CORS : la PWA GO est le premier appelant navigateur cross-origin
        </h3>
        <ul className="space-y-2 text-sm text-rose-900/90 list-disc list-inside">
          <li>
            <Mono>backend/.htaccess</Mono> définit déjà{' '}
            <Mono>Header always set Access-Control-Allow-Origin "*"</Mono> de façon globale. <Mono>go.php</Mono>{' '}
            s'appuie dessus et ne doit <strong>pas</strong> ajouter son propre en-tête ACAO - avec deux
            en-têtes <Mono>Access-Control-Allow-Origin</Mono>, les navigateurs rejettent la réponse.
          </li>
          <li>
            <Mono>go.php</Mono> répond donc aux requêtes préliminaires <Mono>OPTIONS</Mono> par{' '}
            <Mono>200</Mono> et laisse sinon le CORS à <Mono>.htaccess</Mono>. Autrement dit,{' '}
            <strong>mod_headers et le .htaccess global doivent être actifs en prod</strong> (c'est le
            cas - livrés avec le backend). Si les médias/chargements GO échouent dans le navigateur avec
            une erreur CORS, vérifiez d'abord ce point.
          </li>
          <li>
            Les médias du scénario (fond, sons, polices) passent par{' '}
            <Mono>go.php?action=media</Mono> au lieu d'être servis directement depuis{' '}
            <Mono>/media</Mono>, justement pour porter cet unique en-tête CORS global.
          </li>
        </ul>
      </div>

      {/* Runbook 1 - DB migration */}
      <GuideSection icon={<Database className="w-5 h-5" />} color="bg-blue-500" title="1 · Appliquer la migration de base GO">
        <div className="space-y-4 mb-4">
          <Step n={1}>
            <p>
              <strong>Exécuter la migration avant de déployer le PHP.</strong> Le fichier{' '}
              <Mono>backend/database/add_taghunter_go_foundations.sql</Mono> est entièrement{' '}
              <em>idempotent</em> et protégé pour un usage en production - chaque modification de
              colonne / index / clé étrangère vérifie <Mono>INFORMATION_SCHEMA</Mono> et émule
              l'ajout-si-absent via <Mono>PREPARE</Mono>/<Mono>EXECUTE</Mono> (MySQL 8.4 n'a pas{' '}
              <Mono>ADD COLUMN IF NOT EXISTS</Mono>). Sans risque sur une base vierge et relançable sans
              danger.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Le plus simple - phpMyAdmin.</strong> Collez tout le <Mono>.sql</Mono> en un
              seul lot (les variables <Mono>@</Mono> qu'il utilise persistent d'une instruction à
              l'autre sur une même connexion) et exécutez-le. Sauvegardez la base avant (Exporter).
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Ou utiliser le script ponctuel.</strong> <Mono>backend/apply_taghunter_go_migration.php</Mono>{' '}
              exécute tout le fichier via un seul <Mono>exec()</Mono> (il n'est <em>pas</em> découpé
              sur <Mono>;</Mono>, donc les blocs d'instructions préparées sont conservés). Définissez
              son jeton, téléversez-le, appelez-le une fois, puis supprimez-le :
            </p>
            <CodeBlock>{`https://YOUR-STUDIO-DOMAIN/backend/apply_taghunter_go_migration.php?token=YOUR_SECRET`}</CodeBlock>
          </Step>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800">
          Ce qu'elle ajoute : le game_meta de <Mono>scenarios</Mono> reçoit <Mono>adaptable_go</Mono> /{' '}
          <Mono>go_answer_count</Mono> / <Mono>scenario_default_go_pattern</Mono> (JSON, pas de colonne) ;{' '}
          <Mono>clients</Mono> reçoit <Mono>go_enabled</Mono> / <Mono>go_subscription_active</Mono> /{' '}
          <Mono>go_subscription_valid_until</Mono> ; <Mono>patterns</Mono> reçoit <Mono>mode</Mono> /{' '}
          <Mono>answer_count</Mono> ; <Mono>client_scenarios</Mono> reçoit <Mono>mode</Mono> /{' '}
          <Mono>pattern_id</Mono> (et un index d'unicité par mode) ; nouvelles tables{' '}
          <Mono>go_loads</Mono> et <Mono>go_scores</Mono>.
        </div>
      </GuideSection>

      {/* Runbook 2 - backend PHP */}
      <GuideSection icon={<Server className="w-5 h-5" />} color="bg-purple-500" title="2 · Déployer le backend PHP">
        <div className="space-y-4 mb-4">
          <Step n={1}>
            <p>
              <strong>Téléverser l'endpoint GO.</strong> Copiez <Mono>backend/api/go.php</Mono> sur le
              serveur. Il est public (sans session) et n'autorise chaque <Mono>load</Mono> que si{' '}
              <Mono>go_enabled</Mono> (interrupteur général) &amp;&amp; la facturation GO n'a pas
              dépassé le délai de grâce (<Mono>go_billing_overdue_since</Mono> + <Mono>go_billing_grace_days</Mono>)
              &amp;&amp; un accès <Mono>mode='go'</Mono> existe &amp;&amp; le scénario a l'indicateur{' '}
              <Mono>adaptable_go</Mono>.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Téléverser les endpoints modifiés.</strong> <Mono>clients.php</Mono> (la liste
              autorisée de update accepte désormais les trois indicateurs GO),{' '}
              <Mono>client_scenarios.php</Mono> (add/remove/list prennent <Mono>mode</Mono>) et{' '}
              <Mono>patterns.php</Mono> (create/update enregistrent <Mono>mode</Mono> +{' '}
              <Mono>answer_count</Mono>).
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Vérifier le CORS.</strong> Voir l'encadré rose ci-dessus - <Mono>go.php</Mono>{' '}
              doit s'appuyer sur l'ACAO du <Mono>.htaccess</Mono> global et ne pas émettre le sien.
              Après le déploiement, vérification rapide : <Mono>go.php?action=load</Mono> et une
              requête <Mono>OPTIONS</Mono> doivent chacun renvoyer exactement <strong>un</strong>{' '}
              en-tête <Mono>Access-Control-Allow-Origin</Mono>.
            </p>
          </Step>
        </div>
      </GuideSection>

      {/* Runbook 3 - studio frontend */}
      <GuideSection icon={<Monitor className="w-5 h-5" />} color="bg-indigo-500" title="3 · Déployer le frontend de Studio">
        <p className="text-sm text-gray-700 mb-4">
          Rien de spécifique à GO ici - l'interface de création est livrée dans le bundle Studio
          habituel. Compilez avec les URL relatives de prod et téléversez <Mono>dist/</Mono> exactement
          comme dans le guide <strong>Déploiement et versions</strong>.
        </p>
        <ul className="text-sm text-gray-700 space-y-1 list-disc list-inside">
          <li>La création GO est <strong>réservée aux administrateurs</strong> - les licenciés ne voient rien de GO dans l'éditeur de scénario.</li>
          <li>La barre latérale admin gagne un groupe <strong>GO</strong> (Scénarios / Licenciés / Statistiques).</li>
          <li>Les réglages GO de chaque licencié se trouvent sur la page du licencié, dans la section <strong>Scénarios GO</strong>.</li>
        </ul>
      </GuideSection>

      {/* Runbook 4 - the PWA */}
      <GuideSection icon={<UploadCloud className="w-5 h-5" />} color="bg-emerald-500" title="4 · Compiler et héberger la PWA GO">
        <div className="space-y-4 mb-4">
          <Step n={1}>
            <p>
              <strong>Définir l'environnement de build.</strong> Dans <Mono>taghunter-go/</Mono>, les
              deux valeurs <Mono>VITE_*</Mono> sont intégrées au moment du build (comme pour Studio) :
            </p>
            <CodeBlock>{`# taghunter-go/.env.production
VITE_GO_API_BASE=https://studio.taghunter.fr/backend/api   # where go.php lives
VITE_GO_BASE_URL=https://go.taghunter.fr                   # used by the studio QR builder`}</CodeBlock>
          </Step>
          <Step n={2}>
            <p>
              <strong>Remplacer les icônes provisoires.</strong> Remplacez les icônes provisoires{' '}
              <Mono>public/pwa-*.png</Mono> (192 / 512 / maskable) par les vraies icônes de la marque -
              ce sont elles qu'installe « Ajouter à l'écran d'accueil ».
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Compiler et téléverser.</strong> <Mono>npm run build</Mono> produit un{' '}
              <Mono>dist/</Mono> statique. Téléversez son contenu à la racine web de{' '}
              <Mono>go.taghunter.fr</Mono>. C'est un simple site statique - ni PHP, ni base de données.
            </p>
          </Step>
          <Step n={4}>
            <p>
              <strong>Servir en HTTPS.</strong> Le service worker d'une PWA (jeu hors ligne,
              installation) ne s'enregistre que sur une origine sécurisée : <Mono>go.taghunter.fr</Mono>{' '}
              a donc besoin d'un certificat TLS valide. En simple <Mono>http://</Mono>, la page se
              charge mais ne s'installe pas et ne fonctionne pas hors ligne.
            </p>
          </Step>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-sm text-emerald-900">
          <strong>Fonctionnement hors ligne :</strong> le joueur ouvre le lien du QR une fois{' '}
          <em>en ligne</em> ; la PWA charge le bundle depuis <Mono>go.php?action=load</Mono> et met en
          cache les médias du scénario (fond / sons / polices) sous forme de Blobs dans IndexedDB.
          Après ce chargement en ligne, un seul téléphone par équipe joue entièrement hors ligne ; les
          scores sont mis en file d'attente et envoyés à la reconnexion.
        </div>
        <div className="mt-3 bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-sm text-emerald-900">
          <strong>Aucun code de session à saisir :</strong> le groupe de classement est attribué côté
          serveur au <Mono>load</Mono> (la session <em>en cours</em> du scénario) : les joueurs ne
          saisissent qu'un nom d'équipe. L'opérateur sépare les sessions avec{' '}
          <strong>Nouvelle session</strong> sur la page Sessions GO - ceux qui scannent ensuite
          rejoignent le nouveau groupe, tandis que les équipes déjà en jeu gardent le leur. Si personne
          n'a démarré de session, le premier chargement en crée une automatiquement : cela fonctionne
          donc aussi sans aucune configuration. (Un QR par événement portant{' '}
          <Mono>&amp;session=</Mono> reste prioritaire si besoin.)
        </div>
      </GuideSection>

      {/* Runbook 5 - turn it on for a client */}
      <GuideSection icon={<ClipboardCheck className="w-5 h-5" />} color="bg-cyan-500" title="Activer GO pour un licencié et un scénario">
        <p className="text-sm text-gray-700 mb-4">
          Une fois tout déployé, l'activation de GO pour un vrai opérateur se fait entièrement dans
          Studio :
        </p>
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Rendre le scénario compatible GO.</strong> Dans l'éditeur de scénario Mystery
              (admin), cochez <strong>Adaptable à Tag Hunter GO</strong>, donnez un code court à chaque
              énigme, puis dans la section des modèles choisissez le modèle GO par défaut du scénario ou
              utilisez <strong>Créer aléatoire</strong> (il définit la bonne lettre pour chaque
              énigme).
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Activer GO pour le licencié.</strong> Sur la page du licencié, ouvrez la section{' '}
              <strong>Scénarios GO</strong> et activez <strong>GO activé</strong> +{' '}
              <strong>abonnement actif</strong> (et une date de fin de validité si l'abonnement est
              limité dans le temps), puis <strong>Enregistrer les réglages GO</strong>.
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Donner accès au scénario GO.</strong> Toujours dans cette section, ajoutez le
              scénario GO au licencié - l'accès utilise automatiquement le modèle GO par défaut du
              scénario.
            </p>
          </Step>
          <Step n={4}>
            <p>
              <strong>Partager le QR.</strong> Le licencié récupère les QR codes GO (générés pour{' '}
              <Mono>go.taghunter.fr</Mono>) dans son propre espace Studio ; les joueurs scannent,
              chargent une fois en ligne, puis jouent.
            </p>
          </Step>
        </div>
        <button
          onClick={() => onNavigate?.('go-statistics')}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          <Activity className="w-4 h-4" />
          Statistiques d'utilisation GO
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </GuideSection>

      {/* Caveats */}
      <GuideSection icon={<AlertTriangle className="w-5 h-5" />} color="bg-amber-500" title="Limites et points connus">
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-4 text-sm text-amber-900">
          <div>
            <p className="font-semibold mb-1">Les tests sur de vrais appareils restent à faire.</p>
            <p>
              Le parcours GO complet est terminé côté code et compile sans erreur, mais la PWA n'a pas
              encore été testée sur de vrais téléphones. Testez d'abord iOS - le hors-ligne des PWA iOS
              et « Ajouter à l'écran d'accueil » sont historiquement fragiles, et l'audio iOS doit être
              débloqué par un geste de l'utilisateur (l'app débloque les sons à la première lettre
              touchée).
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Le briefing doit se faire en ligne.</p>
            <p>
              L'unique chargement en ligne de chaque téléphone doit réussir avant de passer hors ligne.
              Sur place, un partage de connexion de l'animateur sert de solution de secours si les
              téléphones des joueurs n'ont pas de données mobiles.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Des téléphones personnels hétérogènes.</p>
            <p>
              Les joueurs utilisent leurs propres appareils : la saisie du code doit fonctionner du
              premier coup, sans aide. Gardez des codes courts sans ambiguïté (le générateur évite déjà
              O/0, I/1/l).
            </p>
          </div>
        </div>
      </GuideSection>

      <div className="flex items-start gap-2 text-xs text-gray-500 border-t border-gray-200 pt-4">
        <Database className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>
          Périmètre : mise en production de Tag Hunter GO. L'API GO elle-même ne figure pas dans la
          référence des endpoints (c'est une API publique pour la PWA, hors API d'administration) -
          voir <Mono>backend/api/go.php</Mono> pour <Mono>load</Mono> / <Mono>score</Mono> /{' '}
          <Mono>leaderboard</Mono> (scénario + plage horaire) / <Mono>preview</Mono> /{' '}
          <Mono>media</Mono> / <Mono>go_stats</Mono>.
        </p>
      </div>
    </div>
  );
}

function GuidePickerButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
        active
          ? 'bg-gray-900 text-white'
          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function AndroidReaderTestingGuide() {
  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <Smartphone className="w-7 h-7 text-gray-700" />
        <h2 className="text-2xl font-bold text-gray-900">Tester le lecteur SI Android</h2>
      </div>
      <p className="text-gray-600 mb-8 max-w-3xl">
        Comment vérifier que le lecteur SportIdent fonctionne sur une tablette ou un téléphone
        Android. Le composant CP210x du lecteur nécessite un pilote noyau sous Windows (Studio en
        fournit un) ; Android gère le CP210x en espace utilisateur, il n'y a donc{' '}
        <strong>aucun pilote à installer</strong> - il suffit d'un appareil compatible USB hôte et
        d'une autorisation à accorder une seule fois.
      </p>

      {/* Concepts */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 mb-10">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <FileJson className="w-4 h-4" />
          Ce qui change par rapport au desktop
        </h3>
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            <strong>Aucun pilote à installer.</strong> Le composant du lecteur (Silicon Labs CP210x, VID{' '}
            <Mono>0x10C4</Mono> / PID <Mono>0x800A</Mono>) est piloté par{' '}
            <Mono>mik3y/usb-serial-for-android</Mono>, une bibliothèque en espace utilisateur intégrée
            à l'APK. Plug-and-play sur tout appareil compatible USB hôte.
          </li>
          <li>
            <strong>L'USB OTG est indispensable.</strong> L'appareil doit prendre en charge le mode
            USB <em>hôte</em> (pas seulement la recharge). La plupart des tablettes Android récentes et
            des téléphones de 2018 et après conviennent ; les téléphones d'entrée de gamme pas
            toujours. Vérification rapide : branchez un clavier USB via un adaptateur OTG - si la
            saisie fonctionne, le lecteur fonctionnera aussi.
          </li>
          <li>
            <strong>Autorisation demandée une seule fois.</strong> La première fois qu'un
            périphérique CP210x est branché alors que Playground est installé, Android affiche une
            boîte de dialogue système demandant d'autoriser l'app à accéder au périphérique. Les
            connexions suivantes se font sans demande.
          </li>
          <li>
            <strong>Le branchement à chaud ramène l'app au premier plan.</strong> Le manifeste de
            l'app déclare un filtre d'intent sur <Mono>USB_DEVICE_ATTACHED</Mono> limité au VID/PID du
            lecteur - brancher le lecteur alors que Playground est installé lance donc l'app (ou la
            ramène au premier plan) automatiquement.
          </li>
        </ul>
      </div>

      {/* Runbook 1 - hardware */}
      <GuideSection
        icon={<Usb className="w-5 h-5" />}
        color="bg-fuchsia-500"
        title="Matériel nécessaire"
      >
        <ul className="text-sm text-gray-700 space-y-2 list-disc list-inside">
          <li>Un appareil sous Android 7.0 ou plus (<Mono>minSdk</Mono> vaut 24).</li>
          <li>
            Un adaptateur USB OTG adapté au port de l'appareil : <Mono>USB-C → USB-A female</Mono>{' '}
            pour la plupart des appareils actuels, micro-USB OTG pour les plus anciens.
          </li>
          <li>
            Une balise maître SportIdent - BSM7, BSM8 ou BSM-USB - avec son câble USB-A.
          </li>
          <li>Au moins une puce SI (SI8 / SI9 / SI10 / SI11) à badger.</li>
          <li>
            <em>Facultatif mais utile :</em> un hub OTG avec alimentation traversante si la tablette
            doit charger pendant le test (sinon le mode USB hôte bloque la recharge sur la plupart des
            appareils).
          </li>
        </ul>
      </GuideSection>

      {/* Runbook 2 - environment */}
      <GuideSection
        icon={<Wrench className="w-5 h-5" />}
        color="bg-blue-500"
        title="Installer la chaîne d'outils Rust + Android"
      >
        <p className="text-sm text-gray-700 mb-4">
          À faire une seule fois par machine de dev. Passez cette étape si vous avez déjà livré des
          builds Android.
        </p>
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Installer Android Studio</strong> (n'importe quelle version récente), puis dans{' '}
              <strong>SDK Manager → SDK Tools</strong> cochez :
            </p>
            <ul className="list-disc list-inside ml-2 text-sm text-gray-700">
              <li><strong>NDK (Side by side)</strong> - LTS actuelle</li>
              <li><strong>Android SDK Platform-Tools</strong></li>
              <li><strong>Android SDK Build-Tools</strong></li>
              <li><strong>Android SDK Command-line Tools</strong></li>
            </ul>
          </Step>
          <Step n={2}>
            <p>
              <strong>Ajouter les cibles Android de Rust</strong> pour que cargo puisse faire de la
              compilation croisée :
            </p>
            <CodeBlock>{`rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android`}</CodeBlock>
          </Step>
          <Step n={3}>
            <p>
              <strong>Exporter les variables d'environnement</strong> pour que{' '}
              <Mono>cargo tauri android</Mono> trouve le SDK et le NDK. Placez-les dans votre profil
              shell / PowerShell <Mono>$PROFILE</Mono> :
            </p>
            <CodeBlock>{`# PowerShell - adjust paths to match your install.
# To find your installed NDK version, run:
#   Get-ChildItem "$env:LOCALAPPDATA\\Android\\Sdk\\ndk" -Directory
# The folder name IS the version (e.g. 30.0.14904198). If you have several,
# pick the highest stable one.
$env:ANDROID_HOME = "$env:LOCALAPPDATA\\Android\\Sdk"
$env:NDK_HOME = "$env:ANDROID_HOME\\ndk\\<version>"   # e.g. 30.0.14904198
$env:JAVA_HOME = "C:\\Program Files\\Android\\Android Studio\\jbr"
$env:Path += ";$env:ANDROID_HOME\\platform-tools;$env:JAVA_HOME\\bin"`}</CodeBlock>
          </Step>
          <Step n={4}>
            <p>
              <strong>Activer les options pour les développeurs et le débogage USB</strong> sur
              l'appareil Android (Paramètres → À propos → touchez 7 fois « Numéro de build », puis
              Paramètres → Options pour les développeurs → Débogage USB). Branchez l'appareil sur la
              machine de dev et acceptez la demande « Autoriser le débogage USB ? ».
            </p>
          </Step>
          <Step n={5}>
            <p>
              <strong>Vérifier avec adb.</strong> Depuis la machine de dev :
            </p>
            <CodeBlock>{`adb devices
# expected:
# List of devices attached
# <serial>    device`}</CodeBlock>
          </Step>
        </div>
      </GuideSection>

      {/* Runbook 3 - build & deploy */}
      <GuideSection
        icon={<Package className="w-5 h-5" />}
        color="bg-emerald-500"
        title="Compiler et déployer sur l'appareil"
      >
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Lancer un build de dev en direct.</strong> Depuis{' '}
              <Mono>taghunter_playground/</Mono> :
            </p>
            <CodeBlock>{`npm run android:dev
# or, equivalently:
# cargo tauri android dev`}</CodeBlock>
            <p>
              Cela compile la cdylib Rust pour l'ABI de l'appareil, génère l'APK, l'installe via adb
              et démarre l'app avec le rechargement à chaud pointant vers votre serveur de dev Vite
              local.
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Ou générer un APK de debug autonome</strong> à confier à quelqu'un d'autre pour
              qu'il le teste :
            </p>
            <CodeBlock>{`npm run android:build -- --debug
# APK lands under:
# src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb install -r app-universal-debug.apk`}</CodeBlock>
          </Step>
          <Step n={3}>
            <p>
              <strong>Vérification de base.</strong> Ouvrez l'app - elle doit arriver sur l'écran
              d'accueil exactement comme la version desktop. Surveillez <Mono>adb logcat</Mono> dans
              un autre terminal en filtrant sur le tag JNI :
            </p>
            <CodeBlock>{`adb logcat -v color "MainActivity:I" "*:E"`}</CodeBlock>
          </Step>
        </div>
      </GuideSection>

      {/* Runbook 4 - on-device test */}
      <GuideSection
        icon={<ClipboardCheck className="w-5 h-5" />}
        color="bg-cyan-500"
        title="Tests sur l'appareil"
      >
        <p className="text-sm text-gray-700 mb-4">
          Avec l'APK installé et l'appareil allumé et déverrouillé :
        </p>
        <div className="space-y-4">
          <Step n={1}>
            <p>
              <strong>Brancher le lecteur via OTG.</strong> Android affiche une boîte de dialogue
              système : « Autoriser <em>Tag Hunter Playground</em> à accéder au périphérique USB ? » -
              touchez <strong>OK</strong>. Si l'app n'était pas ouverte, elle doit passer au premier
              plan automatiquement (le filtre du manifeste se déclenche).
            </p>
          </Step>
          <Step n={2}>
            <p>
              <strong>Ouvrir Appareils.</strong> Le lecteur doit apparaître sous le nom{' '}
              « <em>SportIdent master</em> » (ou similaire - cela vient du descripteur USB du
              composant). VID/PID affichés : <Mono>10c4 / 800a</Mono>. Touchez{' '}
              <strong>Démarrer</strong>.
            </p>
          </Step>
          <Step n={3}>
            <p>
              <strong>Badger une puce sur la balise.</strong> L'état du lecteur passe par{' '}
              <Mono>awakening → listening → reading → listening</Mono>, et un événement de lecture de
              puce est émis avec l'ID de la puce + les poinçons. Dans <Mono>logcat</Mono>, vous
              verrez <Mono>si://card-read</Mono> sur le pont JS.
            </p>
          </Step>
          <Step n={4}>
            <p>
              <strong>Test d'inactivité.</strong> Laissez la balise inactive pendant plus de 60
              secondes, puis badgez à nouveau. Le lecteur doit se réveiller et lire la deuxième puce
              sans reconnexion manuelle.
            </p>
          </Step>
          <Step n={5}>
            <p>
              <strong>Débrancher en cours de session.</strong> Arrachez le câble OTG pendant que le
              lecteur est en <Mono>listening</Mono>. L'app doit signaler « lecteur déconnecté » en
              moins d'une seconde - même comportement que sur desktop.
            </p>
          </Step>
          <Step n={6}>
            <p>
              <strong>Rebrancher.</strong> Rebranchez le lecteur. L'autorisation est désormais
              mémorisée : pas de boîte de dialogue. Touchez Démarrer. Lisez une autre puce. Enchaînez
              20 puces d'affilée pour éprouver la liaison.
            </p>
          </Step>
        </div>
      </GuideSection>

      {/* Troubleshooting */}
      <GuideSection
        icon={<AlertTriangle className="w-5 h-5" />}
        color="bg-amber-500"
        title="Dépannage"
      >
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-4 text-sm text-amber-900">
          <div>
            <p className="font-semibold mb-1">« USB permission denied » juste après le branchement.</p>
            <p>
              L'utilisateur a fermé la boîte de dialogue système. Débranchez, rebranchez, puis
              touchez <strong>OK</strong> quand elle réapparaît. Si elle ne réapparaît pas, révoquez
              les autorisations USB de l'app via Paramètres → Applications → Tag Hunter Playground →
              Autorisations, puis rebranchez.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Le lecteur n'apparaît pas dans le sélecteur d'appareils.</p>
            <p>
              L'appareil n'est probablement pas en mode USB hôte. Faites le test du clavier (branchez
              un clavier USB via OTG et vérifiez que la saisie fonctionne). Sur certains appareils, il
              faut activer le mode USB hôte dans les options pour les développeurs. Si le mode hôte
              fonctionne mais que le sélecteur reste vide, consultez <Mono>adb logcat</Mono> - le
              VID/PID du lecteur est journalisé quand le filtre du manifeste correspond.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">L'app passe au premier plan au branchement mais le sélecteur est vide.</p>
            <p>
              Le système a transmis l'intent mais l'interrogation des appareils côté JS n'a pas encore
              eu lieu. Attendez ~2 s - le sélecteur se rafraîchit à intervalle court. S'il n'apparaît
              toujours pas, le descripteur du périphérique ne correspond peut-être pas exactement au
              CP210x (composant clone avec un autre PID). Capturez <Mono>adb shell dumpsys usb</Mono>{' '}
              et comparez le VID/PID avec <Mono>res/xml/device_filter.xml</Mono>.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Aucun événement de lecture de puce alors que le lecteur indique <em>listening</em>.</p>
            <p>
              Les octets ne transitent pas par le pont JNI. Filtrez logcat sur{' '}
              <Mono>sportident-rx</Mono> (le nom du thread de lecture). Si ce thread n'est pas actif,
              le gestionnaire d'E/S n'a jamais démarré - vérifiez si{' '}
              <Mono>SportIdentSerial.open()</Mono> a renvoyé un handle non nul (journalisé en cas
              d'échec).
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Échec du build : <Mono>aarch64-linux-android-clang: not found</Mono>.</p>
            <p>
              La chaîne d'outils du NDK n'est pas dans le PATH. Vérifiez que <Mono>NDK_HOME</Mono>{' '}
              pointe vers la bonne version et que{' '}
              <Mono>$NDK_HOME/toolchains/llvm/prebuilt/&lt;host&gt;/bin</Mono> contient les
              compilateurs croisés.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Échec du build : <Mono>Permission &lt;plugin&gt;:default not found</Mono> (ex. <Mono>autostart:default</Mono>).</p>
            <p>
              Une capability accorde une permission à un plugin qui ne compile que sur desktop. Les
              plugins <Mono>updater</Mono>, <Mono>process</Mono> et <Mono>autostart</Mono> sont
              réservés au desktop (les mises à jour mobiles passent par les stores ; il n'y a pas de
              lancement à l'ouverture de session sur mobile), et leur enregistrement Rust est déjà
              conditionné par <Mono>#[cfg(desktop)]</Mono>. La <em>permission</em> doit avoir la même
              portée. Gardez les permissions réservées au desktop hors de{' '}
              <Mono>capabilities/default.json</Mono> (qui s'applique à toutes les cibles, mobile
              compris) et placez-les dans <Mono>capabilities/desktop.json</Mono>, qui porte{' '}
              <Mono>"platforms": ["windows", "macOS", "linux"]</Mono>. Tout nouveau plugin réservé au
              desktop suit la même règle.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">L'app s'installe et se lance mais affiche <Mono>Failed to request http://&lt;ip&gt;:1420/ : error sending request</Mono>.</p>
            <p>
              L'APK est correct - la WebView n'arrive simplement pas à joindre le serveur de dev Vite.
              Tauri sert les builds de dev depuis l'IP LAN de l'ordinateur, l'appareil doit donc
              pouvoir l'atteindre. Cause habituelle : la tablette et l'ordinateur sont sur des{' '}
              <strong>sous-réseaux Wi-Fi différents</strong> (comparez{' '}
              <Mono>adb shell ip addr show wlan0</Mono> avec le <Mono>ipconfig</Mono> du PC - ex.
              appareil en <Mono>192.168.8.x</Mono>, PC en <Mono>192.168.251.x</Mono>). Deux
              solutions :
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>
                <strong>Par USB (recommandé, indépendant du sous-réseau) :</strong> redirigez le
                localhost de l'appareil vers le PC via le câble, puis faites pointer Tauri vers
                localhost :
                <CodeBlock>{`adb reverse tcp:1420 tcp:1420
adb reverse tcp:1421 tcp:1421
$env:TAURI_DEV_HOST = "127.0.0.1"   # PowerShell; bash: export TAURI_DEV_HOST=127.0.0.1
npm run android:dev`}</CodeBlock>
                Le port 1420 est le serveur de dev, le 1421 le HMR (voir <Mono>vite.config.ts</Mono>).
                Les redirections persistent dans le démon adb entre deux redémarrages de l'app, mais
                réappliquez-les si l'appareil se reconnecte.
              </li>
              <li>
                <strong>Par Wi-Fi :</strong> mettez la tablette et le PC sur le <em>même</em> réseau et
                ouvrez le TCP entrant <Mono>1420–1421</Mono> dans le Pare-feu Windows Defender. Un
                simple <Mono>npm run android:dev</Mono> fonctionne alors avec l'IP LAN.
              </li>
            </ul>
            <p className="mt-2">
              Remarque : <Mono>adb reverse</Mono> ne sert qu'en dev. Les vraies parties en LAN exigent
              toujours que la tablette et le poste mère soient sur le même réseau.
            </p>
          </div>
        </div>
      </GuideSection>

      <div className="flex items-start gap-2 text-xs text-gray-500 border-t border-gray-200 pt-4">
        <Database className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>
          Périmètre : transport du lecteur SportIdent. Les lecteurs non CP210x (variantes FTDI) sont
          hors périmètre et nécessiteraient leur propre entrée de filtre VID/PID. iOS n'est pas pris
          en charge - il n'existe pas de matériel SI Bluetooth cible.
        </p>
      </div>
    </div>
  );
}
