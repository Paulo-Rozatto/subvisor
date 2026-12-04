import { IMAGE_LIST } from "../app.js";
import { requestShutdown } from "../api-consumer.js";
import { saveAllImages } from "../autosave.js";

const shutdownButton = document.querySelector("#shutdown-button");
const shutdownOverlay = document.querySelector("#shutdown-overlay");

async function handleShutdown() {
    const hasUnsaved = IMAGE_LIST.some((img) => !img.saved);

    if (hasUnsaved) {
        const shouldSave = confirm(
            "Existem alterações não salvas. Deseja salvar tudo antes de encerrar o Subvisor?"
        );
        if (shouldSave) {
            try {
                await saveAllImages();
            } catch (e) {
                console.error("ERRO: falha ao salvar antes de encerrar", e);
                if (
                    !confirm(
                        "Não foi possível salvar todas as alterações. Deseja encerrar o servidor mesmo assim?"
                    )
                ) {
                    return;
                }
            }
        }
    }

    if (!confirm("Deseja encerrar o servidor Subvisor?")) {
        return;
    }

    try {
        await requestShutdown();
        for (const img of IMAGE_LIST) {
            img.saved = true;
        }
        shutdownOverlay.classList.remove("hide");
        window.close();
    } catch (e) {
        console.error("ERRO: falha ao encerrar o servidor", e);
        alert(
            "Não foi possível encerrar o servidor automaticamente. Verifique se o backend está em execução."
        );
    }
}

shutdownButton.addEventListener("click", handleShutdown);
