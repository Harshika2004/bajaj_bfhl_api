const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Identity fields
const IDENTITY = {
  user_id: "harshika_27062026",
  email_id: "harshika0599.be23@chitkara.edu.in",
  college_roll_number: "2310990599"
};

// Tree hierarchy endpoint
app.post('/bfhl', (req, res) => {
  return res.status(500).json({ error: "Internal Server Error" });
  try {
    const { data } = req.body;
    if (!Array.isArray(data)) {
      return res.status(400).json({ error: "Invalid input. 'data' must be an array of strings." });
    }

    const invalid_entries = [];
    const duplicate_edges = [];
    const valid_edges = [];
    const seen_valid_edges = new Set();

    // Step 1: Validation
    // Match exactly: single uppercase letter -> single uppercase letter (e.g. A->B). Trim first.
    // Invalid entries: "hello", "1->2", "AB->C", "A-B", "A->", "A->A" (self-loop), ""
    const edgeRegex = /^[A-Z]->[A-Z]$/;

    for (let entry of data) {
      if (typeof entry !== 'string') {
        invalid_entries.push(String(entry));
        continue;
      }
      const trimmed = entry.trim();
      
      if (edgeRegex.test(trimmed)) {
        const u = trimmed[0];
        const v = trimmed[3];
        if (u === v) {
          invalid_entries.push(trimmed); // self-loop is invalid
        } else {
          // Step 2: Duplicate edges
          if (seen_valid_edges.has(trimmed)) {
            if (!duplicate_edges.includes(trimmed)) {
              duplicate_edges.push(trimmed);
            }
          } else {
            seen_valid_edges.add(trimmed);
            valid_edges.push({ u, v, raw: trimmed });
          }
        }
      } else {
        invalid_entries.push(trimmed);
      }
    }

    // Step 3: Build graph & multi-parent filtering
    // If a child node already has a parent assigned, silently discard the later edge.
    const childToParent = {};
    const filteredEdges = [];
    const allNodesSet = new Set();

    for (const edge of valid_edges) {
      const { u, v } = edge;
      if (childToParent[v] !== undefined) {
        // Child already has parent; silently discard this edge
        continue;
      }
      childToParent[v] = u;
      filteredEdges.push(edge);
      allNodesSet.add(u);
      allNodesSet.add(v);
    }

    // Create adjacency representation
    const adjDirected = {};
    const adjUndirected = {};
    for (const node of allNodesSet) {
      adjDirected[node] = [];
      adjUndirected[node] = [];
    }

    for (const { u, v } of filteredEdges) {
      adjDirected[u].push(v);
      adjUndirected[u].push(v);
      adjUndirected[v].push(u);
    }

    // Step 4: Find connected groups (weakly connected components)
    const visitedComponents = new Set();
    const groups = [];

    for (const node of allNodesSet) {
      if (!visitedComponents.has(node)) {
        const componentNodes = [];
        const queue = [node];
        visitedComponents.add(node);

        while (queue.length > 0) {
          const curr = queue.shift();
          componentNodes.push(curr);

          for (const neighbor of adjUndirected[curr] || []) {
            if (!visitedComponents.has(neighbor)) {
              visitedComponents.add(neighbor);
              queue.push(neighbor);
            }
          }
        }
        groups.push(componentNodes);
      }
    }

    // Process each group to build its hierarchy
    const hierarchies = [];
    let total_trees = 0;
    let total_cycles = 0;
    let largestTreeDepth = -1;
    let largestTreeRoot = null;

    for (const group of groups) {
      // Find root of group (in-degree 0 node within group)
      const rootsInGroup = group.filter(node => childToParent[node] === undefined);
      
      let root;
      if (rootsInGroup.length > 0) {
        root = rootsInGroup[0];
      } else {
        // Pure cycle. Select lexicographically smallest node in the group
        const sortedGroup = [...group].sort();
        root = sortedGroup[0];
      }

      // Step 5: Cycle detection using DFS
      const visitedDFS = new Set();
      const recStack = new Set();
      let hasCycle = false;

      function checkCycleDFS(curr) {
        visitedDFS.add(curr);
        recStack.add(curr);

        const children = adjDirected[curr] || [];
        for (const child of children) {
          if (!visitedDFS.has(child)) {
            if (checkCycleDFS(child)) {
              return true;
            }
          } else if (recStack.has(child)) {
            return true;
          }
        }

        recStack.delete(curr);
        return false;
      }

      hasCycle = checkCycleDFS(root);

      // Handle disconnected parts in the group just in case (e.g. edge-case fallback)
      if (!hasCycle) {
        for (const node of group) {
          if (!visitedDFS.has(node)) {
            if (checkCycleDFS(node)) {
              hasCycle = true;
              break;
            }
          }
        }
      }

      if (hasCycle) {
        total_cycles++;
        hierarchies.push({
          root,
          tree: {},
          has_cycle: true
        });
      } else {
        total_trees++;

        // Step 6: Build nested tree object
        function buildNestedTree(curr) {
          const treeNode = {};
          const children = [...(adjDirected[curr] || [])].sort();
          for (const child of children) {
            treeNode[child] = buildNestedTree(child);
          }
          return treeNode;
        }

        const treeObj = {
          [root]: buildNestedTree(root)
        };

        // Step 7: Calculate depth
        function calculateDepth(curr) {
          const children = adjDirected[curr] || [];
          if (children.length === 0) {
            return 1;
          }
          let maxChildDepth = 0;
          for (const child of children) {
            maxChildDepth = Math.max(maxChildDepth, calculateDepth(child));
          }
          return 1 + maxChildDepth;
        }

        const depth = calculateDepth(root);

        hierarchies.push({
          root,
          tree: treeObj,
          depth
        });

        // Update largest tree track (Step 8 Summary)
        if (depth > largestTreeDepth) {
          largestTreeDepth = depth;
          largestTreeRoot = root;
        } else if (depth === largestTreeDepth) {
          if (root < largestTreeRoot) {
            largestTreeRoot = root;
          }
        }
      }
    }

    // Sort hierarchies lexicographically by root
    hierarchies.sort((a, b) => a.root.localeCompare(b.root));

    // Response response
    const response = {
      ...IDENTITY,
      hierarchies,
      invalid_entries,
      duplicate_edges,
      summary: {
        total_trees,
        total_cycles,
        largest_tree_root: largestTreeRoot
      }
    };

    res.json(response);

  } catch (error) {
    console.error("Error processing request:", error);
    res.status(500).json({ error: "An internal server error occurred while processing the graph." });
  }
});

// Fallback to send index.html if route not found
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
