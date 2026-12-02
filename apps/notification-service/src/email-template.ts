type TemplateInput = {projectId:string; projectName:string; role:'EDITOR'|'VIEWER'; origin:string};

// Email clients such as Outlook ignore fonts inherited from <body>, so every text element sets its own.
const FONT='font-family:Arial,Helvetica,sans-serif;';

function escapeHtml(value:string):string {
  return value.replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character] || character));
}

export function renderProjectAccessEmail(input:TemplateInput):{subject:string;html:string;text:string} {
  let origin:URL;
  try { origin=new URL(input.origin); } catch { throw new Error('INVALID_APP_ORIGIN'); }
  if(origin.protocol!=='https:' || !origin.hostname || origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash) throw new Error('INVALID_APP_ORIGIN');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.projectId)) throw new Error('INVALID_PROJECT_ID');
  if(typeof input.projectName!=='string' || !input.projectName.trim() || input.projectName.length>100 || !['EDITOR','VIEWER'].includes(input.role)) throw new Error('INVALID_TEMPLATE_INPUT');
  const link=new URL(`/editor/${encodeURIComponent(input.projectId)}`,origin).href;
  const role=input.role==='EDITOR'?'Editor':'Viewer';
  const detail=input.role==='EDITOR'?'You can open the project and make changes available to your role.':'You can open the project with viewer access.';
  const reminder='Sign in with the account that received access. A link alone does not grant access.';
  const unsynced='Diagram changes are not synchronized between accounts.';
  const text=`Archloom\n\nYou have access to a project\n\nA project owner has granted you access to ${input.projectName}.\nYour role: ${role}.\n\n${detail} ${unsynced}\n\nOpen Project: ${link}\n\n${reminder}`;
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Project access</title><style>@media screen and (max-width:480px){.project-action{display:block!important;text-align:center!important}}</style></head><body style="margin:0;background:#090b12;${FONT}color:#e8ebf3"><table role="presentation" style="width:100%;border-collapse:collapse;background:#090b12"><tr><td align="center" style="${FONT}padding:24px 12px"><table role="presentation" style="width:100%;max-width:600px;border-collapse:collapse;background:#10141f;border:1px solid #303745;border-radius:16px"><tr><td style="${FONT}padding:32px"><p style="${FONT}margin:0;color:#f4f7fc;font-size:18px;font-weight:bold"><span style="${FONT}display:inline-block;padding:4px 7px;border:2px solid #16c4d1;border-radius:8px;color:#16c4d1">A</span>&nbsp; Archloom</p><hr style="border:0;border-top:1px solid #303745;margin:28px 0"><h1 style="${FONT}margin:0 0 14px;color:#e8ebf3;font-size:26px;line-height:1.25">You have access to a project</h1><p style="${FONT}color:#c4ccda;font-size:15px;line-height:1.65">A project owner has granted you access to a workspace on Archloom.</p><div style="${FONT}margin:26px 0;padding:19px 20px;border:1px solid #35404f;border-left:3px solid #16c4d1;border-radius:10px;background:#191f2b"><strong style="${FONT}color:#f4f7fc;font-size:17px;overflow-wrap:anywhere">${escapeHtml(input.projectName)}</strong><br><span style="${FONT}color:#9ce9ee;font-size:13px;font-weight:bold">${role} access</span></div><p style="${FONT}color:#c4ccda;font-size:15px;line-height:1.65">${detail} ${unsynced}</p><p style="${FONT}margin:28px 0"><a class="project-action" href="${escapeHtml(link)}" style="${FONT}display:inline-block;padding:13px 22px;border-radius:8px;background:#16c4d1;color:#071218;text-decoration:none;font-size:14px;font-weight:bold">Open Project</a></p><p style="${FONT}border-top:1px solid #303745;padding-top:22px;color:#a9b2c4;font-size:13px;line-height:1.6">${reminder}</p></td></tr></table></td></tr></table></body></html>`;
  return {subject:'You have access to an Archloom project',html,text};
}
