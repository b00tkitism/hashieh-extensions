import type {CloudCapacity,PluginContext,WorkspaceInfo,WorkspaceLimits,WorkspaceProfile,WorkspaceProfiles, WorkspaceStorageLimits} from "@hashieh-ext/api";

export function workspaceProfileFixture(ctx:PluginContext,workspace:()=>WorkspaceInfo) {
 const profiles:WorkspaceProfiles=ctx.workspaces;
 const limits:WorkspaceLimits=ctx.workspaces;
 return {
  profileSupported:()=>ctx.env.supports("workspace-profile")&&ctx.env.supports("workspace-limits")&&ctx.permissions.has("workspaces.profile")&&ctx.permissions.has("settings.open")&&ctx.permissions.has("storage.limits"),
  async workspaceProfile(includeIcon:boolean){
    const p:WorkspaceProfile=await profiles.profile(workspace(),{includeIcon,signal:new AbortController().signal});
    const {icon,...rest}=p;
    if(icon.status!=="ready")return {...rest,icon};
    const bytes=await icon.png.arrayBuffer();
    const view=new DataView(bytes);
    return {...rest,icon:{status:icon.status,size:icon.png.size,type:icon.png.type,width:view.getUint32(16),height:view.getUint32(20)}};
  },
  async cloudLimits(){
    const snapshot:WorkspaceStorageLimits=await limits.storageLimits(workspace(),{signal:new AbortController().signal});
    for(const limit of [snapshot.account,snapshot.workspace] as CloudCapacity[])
      if(limit.remainingBytes!==Math.max(0,limit.capacityBytes-limit.usedBytes))throw new Error("Broken capacity");
    return snapshot;
  },
  async openProfile(){
    return profiles.requestProfileSettings(workspace(),{signal:new AbortController().signal});
  }
 };
}
