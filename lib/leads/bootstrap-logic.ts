type WorkflowStarter = (teamId: number, leadId: number) => Promise<boolean>;

export async function startOpenLeadWorkflows(
  teamIds: number[],
  listOpenLeadIdsForTeam: (teamId: number) => Promise<{ id: number }[]>,
  startWorkflow: WorkflowStarter,
): Promise<number> {
  let started = 0;
  for (const teamId of teamIds) {
    const openLeads = await listOpenLeadIdsForTeam(teamId);
    for (const lead of openLeads) if (await startWorkflow(teamId, lead.id)) started++;
  }
  return started;
}
