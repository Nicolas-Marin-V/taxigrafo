# Diagrama de Flujo de Decisiones y Consecuencias — *TaxiGrafo: Nochebuena*

Este mapa muestra **exactamente** qué desbloquea o penaliza cada decisión del jugador en el código (`data/levels.json` y `src/core/GameState.js`).

## 1. Flujo Completo de Ramificaciones, Opciones de Diálogo y Finales

```mermaid
flowchart TD
    Start["Inicio del Turno\n19:15 · $0 / $150"] --> N0["Nivel 0: Doña Marta\n(Industrial -> Residencial -> Centro)"]

    subgraph L0["Decisión Nivel 0: Doña Marta"]
        N0 --> N0_T["Simpático (tamales)\n+10 paciencia · +$2 bono óptimo\nflag: abuelita_historia_regalo"]
        N0 --> N0_G["Directo / Gruñón\n-5 paciencia · Pista zonas pobladas\nflag: abuelita_aviso_poblado"]
        N0 --> N0_Q["Tranquilo / Callado\n+5 paciencia\nflag: abuelita_viaje_tranquilo"]
    end

    N0_T --> N1["Nivel 1: Mateo (El Escritor)\n(Centro -> Suburbios -> Residencial)"]
    N0_G --> N1
    N0_Q --> N1

    subgraph L1["Decisión Nivel 1: Mateo (El Escritor)"]
        N1 --> N1_Q["Neutral / Callado (ÓPTIMA)\n+10 paciencia · +$4 bono\nDESBLOQUEA BUCLE / ABUSO TAXÍMETRO"]
        N1 --> N1_T["Hablador (lo interrumpe)\n-10 paciencia · Sin bucles\nDisputa si te pasas de c2"]
        N1 --> N1_G["Gruñón\n-20 paciencia · Sin bucles\nDisputa si te pasas de c2"]
    end

    N1_Q --> N2["Nivel 2: Rodrigo (Con Prisa)\n(Residencial -> Centro -> Suburbios)"]
    N1_T --> N2
    N1_G --> N2

    subgraph L2["Decisión Nivel 2: Rodrigo (Con Prisa)"]
        N2 --> N2_T["Hablador / Empático (ÓPTIMA)\n+10 paciencia · +$3 bono óptimo\nflag: rodrigo_historia_lucia"]
        N2 --> N2_Q["Directo / Callado\n+0 paciencia\nflag: rodrigo_enfocado"]
        N2 --> N2_G["Gruñón\n-20 paciencia\nflag: rodrigo_tenso"]
    end

    N2_T --> L2_Res{"¿Llegó en tiempo óptimo\n(c(P) <= c1)?"}
    N2_Q --> L2_Res
    N2_G --> L2_Res

    L2_Res -->|"Sí"| R_OK["flag: rodrigo_a_tiempo\n(+10 paciencia inicial Lucía)"]
    L2_Res -->|"No"| R_LATE["flag: rodrigo_tarde\n(-15 paciencia inicial Lucía)"]

    R_OK --> Tire{"Evento: Llanta Pinchada\n(Tras Nivel 2)"}
    R_LATE --> Tire

    Tire -->|"No reparar ($0)"| BadEnd["FINAL MALO\nVarado en la agencia"]
    Tire -->|"Reparar (-$26 · +26 min)"| N3["Nivel 3: Lucía (Enfadada)\n(Suburbios -> Centro -> Residencial)"]

    subgraph L3["Decisión Nivel 3: Lucía (Enfadada)"]
        N3 --> N3_Q["Callado / Respetuoso (ÓPTIMA)\n+15 paciencia · +$6 bono óptimo\nElla te cuenta lo de Rodrigo"]
        N3 --> N3_T["Hablador (la presiona)\n-10 paciencia\nSin bono"]
        N3 --> N3_G["Gruñón\n-20 paciencia\nSin bono"]
    end

    N3_Q --> Clock1{"¿Reloj >= 00:00?"}
    N3_T --> Clock1
    N3_G --> Clock1

    Clock1 -->|"Sí (sin tiempo)"| EndCheck{"¿Dinero >= $150?"}
    Clock1 -->|"No"| N4["Nivel 4: Don Beto (Ebrio)\n(Residencial -> Industrial -> Suburbios)"]

    subgraph L4["Decisión Nivel 4: Don Beto (Ebrio)"]
        N4 --> N4_All["Cualquier opción sirve\n(Simpático / Callado / Gruñón)\nBUCLE / ABUSO SIEMPRE ACTIVO\nhasta 7 aristas por zona"]
    end

    N4_All --> EndCheck
    EndCheck -->|"Sí ($150+)"| HappyEnd["FINAL FELIZ\nRegalo comprado antes de 00:00"]
    EndCheck -->|"No (< $150)"| NeutralEnd["FINAL NEUTRAL\nTurno completo sin regalo"]
```

---

## 2. Decisiones dentro de Cada Mapa (Trazado de Ruta)

```mermaid
flowchart TD
    MapIn["Entra al Mapa de la Zona\n(Temporizador: 20s)"] --> RadioQ{"¿Sintonizar Radio (+3 min)?"}
    RadioQ -->|"Sí"| RadioModal["Diálogo Locutor Tito\n(Pausa timer 20s)\nRevela hasta 2 atascos activos"]
    RadioModal --> Trace["Trazar camino en grafo\n(hasta 7 tramos si bucle activo)"]
    RadioQ -->|"No"| Trace

    Trace --> TimeQ{"¿Se acabó el tiempo (0s)?"}
    TimeQ -->|"Sí"| Timeout["Completa ruta con Dijkstra\n+5 min penalización de pánico"]
    TimeQ -->|"No (clic en Arrancar)"| Drive["Evalúa c(P) con tráfico real\nActualiza reloj, taxímetro y paciencia"]

    Timeout --> Drive
    Drive --> HitQ{"¿Pisó atasco oculto?"}
    HitQ -->|"Sí"| ReacJam["Reacción de alerta\n+ Demora del atasco"]
    HitQ -->|"No"| ReacOK["Reacción según\nóptimo (c(P)<=c1) vs desvío"]
```
