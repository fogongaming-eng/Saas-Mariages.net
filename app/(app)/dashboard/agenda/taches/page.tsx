import TasksPage from '../../taches/page';

// Ancienne adresse des tâches : elle affiche la même page, sans redirection. Une redirection permanente
// (308) de /dashboard/taches vers ici a existé et reste gardée par certains navigateurs : rediriger dans
// l'autre sens créerait une boucle.
export { metadata } from '../../taches/page';
export const dynamic = 'force-dynamic';
export default TasksPage;
