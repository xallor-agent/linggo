let current=null;
export function executionContext(){return current;}
export async function withExecutionContext(context,run){if(current)throw Error('已有任务正在执行');current=context;try{return await run();}finally{current=null;}}
