/** Nunca ejecuta la tarea dos veces a la vez: lo que se pida mientras corre se resuelve con una sola repetición al acabar. */
export function coalesce(task: () => Promise<void>): () => Promise<void> {
	let running: Promise<void> | undefined
	let again = false

	async function run(): Promise<void> {
		try {
			do {
				again = false
				await task()
			} while (again)
		} finally {
			running = undefined
		}
	}

	return () => {
		if (running) again = true
		else running = run()
		return running
	}
}
