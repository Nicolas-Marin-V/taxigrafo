# Modelo Formal y Propiedades Matemáticas de *TaxiGrafo: Nochebuena*

**Asignatura:** Matemáticas Discretas I  
**Proyecto:** *TaxiGrafo: Nochebuena* (Simulador Narrativo y de Rutas sobre Grafos Ponderados)  
**Integrantes:** Carlos Arturo Parra Camelo, Nicolas Alexander Marin Valencia, Juan Pablo Gómez Sequeda, Kennet Sebastian Rivera  

---

## 1. Descripción del Juego

*TaxiGrafo: Nochebuena* es un videojuego web que combina novela visual y planificación táctica de rutas sobre grafos ponderados. El jugador interpreta a un taxista en el turno nocturno del **23 de diciembre** (de `19:15` a `00:00`, es decir, $285$ minutos disponibles) cuyo objetivo es reunir una meta exacta de dinero ($M = \$150$) para comprar el regalo de Navidad de su hija antes de que cierren las tiendas a medianoche.

El turno se compone de un nivel tutorial (Nivel 0: Doña Marta) y cuatro pasajeros principales (Mateo el Escritor, Rodrigo el Hombre con Prisa, Lucía la Mujer Enfadada y Don Beto el Borracho), además de un evento crítico intermedio (la llanta pinchada tras el Nivel 2). Cada pasajero recorre **3 zonas temáticas** de la ciudad (*Zona Industrial*, *Zona Residencial*, *Centro Urbano* y *Suburbios Norte*). En cada zona, el jugador debe conversar con el pasajero y luego trazar una ruta completa desde un vértice origen hasta un vértice destino dentro de un límite de $20$ segundos, decidiendo si sintoniza la radio (consumiendo $3$ minutos del reloj global para revelar atascos activos) y si optimiza el tiempo para ganar propina o alarga el trayecto para incrementar el taxímetro con pasajeros distraídos.

---

## 2. Definiciones Formales

### Definición 1 (Grafo de Zona)
Cada zona de la ciudad en una etapa $k$ se modela como un grafo no dirigido, simple, conexo y ponderado:
$$G_k = (V_k, E_k, w_k)$$
donde:
- $V_k$ es el conjunto finito de intersecciones (vértices).
- $E_k \subseteq \{\{u, v\} \subseteq V_k \mid u \neq v\}$ es el conjunto de calles (aristas).
- $w_k : E_k \to \mathbb{Z}^+$ es la función de peso base en minutos, generada proceduralmente por partida mediante un generador pseudoaleatorio con semilla $S$:
  $$w_k(e) = \max\big(2,\, \min(11,\, w_0(e) + \Delta_S(e))\big), \quad \Delta_S(e) \in \{-1, 0, 1, 2\}$$

### Definición 2 (Congestión Dinámica por Densidad Zonal)
Sea $\rho_k \in [0, 1]$ la densidad de tráfico de la zona $k$. Se define un subconjunto de aristas congestionadas $T_k \subseteq E_k$ y una función de demora $\delta_k : E_k \to \mathbb{Z}_{\ge 0}$ tal que $\delta_k(e) > 0$ si y solo si $e \in T_k$. El peso efectivo de recorrido es:
$$w'_k(e) = w_k(e) + \delta_k(e)$$

### Definición 3 (Ruta Válida y Costo)
Dado un par origen-destino $(s_k, t_k) \in V_k \times V_k$ con $s_k \neq t_k$, una ruta válida es una caminata $P = (v_0, v_1, \dots, v_m)$ tal que $v_0 = s_k$, $v_m = t_k$ y $e_i = \{v_i, v_{i+1}\} \in E_k$ para todo $0 \le i < m$.  
- Si el pasajero **no** admite bucles, $P$ debe ser un **camino simple** ($v_i \neq v_j$ para $i \neq j$).  
- El costo temporal de $P$ bajo el estado real del tráfico es:
$$c(P) = \sum_{i=0}^{m-1} w'_k(e_i)$$

### Definición 4 (Costos de Referencia $c_1$ y $c_2$)
Ejecutando el algoritmo de **Dijkstra** sobre $(V_k, E_k, w'_k)$ se obtiene el costo mínimo $c_1 = d_{w'_k}(s_k, t_k)$ y una ruta óptima $P^*$. Ejecutando el algoritmo de **Yen** ($K = 2$) sobre el mismo grafo se obtiene el costo del segundo mejor camino simple:
$$c_2 = \min \{ c(P) \mid P \text{ es camino simple de } s_k \text{ a } t_k,\; P \neq P^* \}$$
Para un nivel completo de $3$ etapas, los valores acumulados son $C_1 = \sum_{k=1}^3 c_{1,k}$, $C_2 = \sum_{k=1}^3 c_{2,k}$ y $C(P) = \sum_{k=1}^3 c(P_k)$.

---

## 3. Reglas del Juego como Propiedades Matemáticas

1. **Propiedad de Existencia de Ruta Libre de Atascos:**  
   Durante la generación procedural de $T_k$, toda arista $e \in T_k$ se agrega únicamente si el subgrafo $G_k \setminus T_k$ mantiene conectividad entre $s_k$ y $t_k$. En consecuencia, siempre existe al menos un camino libre de demoras.

2. **Propiedad del Taxímetro y Regla de Pago:**  
   Sea $b = 2.5$ la tarifa base, $r = 0.55$ la tasa por minuto y $m_{\text{disp}} = 0.65$ el factor de penalización por disputa. Para un pasajero con bandera de tolerancia al abuso $\alpha \in \{0, 1\}$ (donde $\alpha = 1$ en Mateo solo con actitud *callado/neutral* y en Don Beto siempre):
   $$\text{Tarifa}(P) = \begin{cases} (b + r \cdot C(P)) \cdot m_{\text{disp}} & \text{si } \alpha = 0 \land C(P) > C_2 \\ b + r \cdot C(P) & \text{en otro caso} \end{cases}$$
   La propina base $\tau(P)$ satisface monotonicidad inversa respecto al desvío cuando $\alpha = 0$:
   $$\tau(P) = \begin{cases} \tau_{\max} + \tau_{\text{diálogo}} & \text{si } C(P) \le C_1 \\ \tau_{\text{med}} + \lfloor \tau_{\text{diálogo}}/2 \rfloor & \text{si } C_1 < C(P) \le C_2 \\ 0 & \text{si } C(P) > C_2 \land \alpha = 0 \end{cases}$$

3. **Propiedad de Restricción Temporal Global:**  
   Sea $t_{\text{actual}}$ el reloj nocturno inicializado en $1155$ (`19:15`) y $t_{\text{límite}} = 1440$ (`00:00`). Cada etapa incrementa el reloj en $C(P_k) + 3 \cdot u_{\text{radio}} + 26 \cdot u_{\text{llanta}}$. Si $t_{\text{actual}} \ge t_{\text{límite}}$, el turno concluye inmediatamente.

4. **Función de Desenlace:**  
   Sea $L \in \{0, 1\}$ la decisión de reparar la llanta pinchada tras el Nivel 2 y $W$ el dinero acumulado al final del turno:
   $$\text{Final}(L, W) = \begin{cases} \text{Final Malo} & \text{si } L = 0 \\ \text{Final Feliz} & \text{si } L = 1 \land W \ge 150 \\ \text{Final Neutral} & \text{si } L = 1 \land W < 150 \end{cases}$$

---

## 4. Demostración Formal

**Teorema (Invariante de Alcanzabilidad Óptima sin Atascos).**  
*Sea $G_k = (V_k, E_k, w_k)$ un grafo de zona conexo generado en el paso 1, y sea $T_k \subseteq E_k$ el conjunto de aristas congestionadas construido secuencialmente mediante la guarda de conectividad en el paso 2. Entonces, el camino óptimo $P^*$ calculado por el algoritmo de Dijkstra en el paso 3 sobre $(V_k, E_k, w'_k)$ tiene costo acotado por la mejor ruta libre de tráfico y el jugador siempre dispone de una ruta válida sin sufrir demoras.*

**Demostración.**  
Procedemos por inducción sobre el tamaño $j = |T_k|$ del conjunto de aristas congestionadas construidas secuencialmente $T_k^{(0)} \subset T_k^{(1)} \subset \dots \subset T_k^{(m)}$:

- **Caso base ($j = 0$):** Inicialmente $T_k^{(0)} = \emptyset$. Como $G_k$ es conexo por definición de la topología de zona, existe al menos un camino simple $P$ entre $s_k$ y $t_k$ en $G_k \setminus T_k^{(0)} = G_k$.

- **Paso inductivo:** Supongamos que en el paso $j$ el grafo residual $H_j = G_k \setminus T_k^{(j)}$ contiene un camino entre $s_k$ y $t_k$. Al considerar una nueva arista candidata $e_{j+1}$, el algoritmo `generateProceduralTraffic` ejecuta Dijkstra sobre $H_j \setminus \{e_{j+1}\}$.
  - Si no existe camino en $H_j \setminus \{e_{j+1}\}$, la arista $e_{j+1}$ es rechazada, por lo que $T_k^{(j+1)} = T_k^{(j)}$ y $H_{j+1} = H_j$ preserva la conectividad.
  - Si existe camino en $H_j \setminus \{e_{j+1}\}$, entonces $T_k^{(j+1)} = T_k^{(j)} \cup \{e_{j+1}\}$ y $H_{j+1}$ mantiene conectividad entre $s_k$ y $t_k$.

Por inducción finita, al concluir el paso 2 existe al menos un camino simple $P_{\text{libre}}$ de $s_k$ a $t_k$ en $G_k \setminus T_k$, cuyo costo bajo $w'_k$ es exactamente $\sum_{e \in P_{\text{libre}}} w_k(e)$.

Finalmente, como $w'_k(e) > 0$ para toda arista $e \in E_k$, el algoritmo de Dijkstra ejecutado en el paso 3 es exacto y halla el camino $P^*$ de costo mínimo global $c_1 = d_{w'_k}(s_k, t_k)$. En particular:
$$c_1 = c(P^*) \le c(P_{\text{libre}})$$
lo cual demuestra que siempre existe una ruta válida libre de atascos y que la ruta óptima hallada por Dijkstra nunca es peor que dicha ruta libre. $\blacksquare$

---

## 5. Referencias

1. Cormen, T. H., Leiserson, C. E., Rivest, R. L., & Stein, C. (2022). *Introduction to Algorithms* (4th ed.). MIT Press. (Capítulo 22: Single-Source Shortest Paths — Algoritmo de Dijkstra).
2. Dijkstra, E. W. (1959). A note on two problems in connexion with graphs. *Numerische Mathematik*, 1(1), 269–271.
3. Yen, J. Y. (1971). Finding the $K$ shortest loopless paths in a network. *Management Science*, 17(11), 712–716.
4. Rosen, K. H. (2019). *Discrete Mathematics and Its Applications* (8th ed.). McGraw-Hill Education. (Capítulo 10: Graphs).
